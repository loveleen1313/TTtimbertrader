// ======================================================================
//  TT Hardware (/hardware…): the new shop, a branch of T.T. Construction. Selling only.
//  Items & stock, bills (sales, always paid in full: no udhaar), purchases from suppliers, shop money & profit.
//  Private: only the logins in routes/access.js ('hardware') can open these pages;
//  everyone else gets the normal Not Found page. Nothing here goes to the Daybook,
//  to TT Construction's money (moneyinandout) or to its stock.
// ======================================================================
const express = require('express');
const moment = require('moment-timezone');
const passport = require('passport');
const bodyParser = require('body-parser');   // comes with express
const access = require('./access');
const H = require('./hardwareModels');
const SUG = require('./hardwareSuggestions');
const { HwItem, HwPlan, HwSupplier, HwSale, HwPurchase, HwMoney, HwCounter, HwShop, HwPrice, HwPhoto, HwAsk, UNITS, GST_RATES, MODES, MONEY_KINDS, EXPENSE_TYPES, rawKey } = H;

const router = express.Router();
const TZ = 'Asia/Kolkata';
const only = access.only('hardware');
const isId = v => /^[a-f\d]{24}$/i.test(String(v || ''));
const S = v => String(v == null ? '' : v);
const text = (v, max) => S(v).replace(/\s+/g, ' ').trim().slice(0, max || 200);
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const num = v => { const t = S(v).replace(/[,\s₹]/g, ''); const n = Number(t); return t !== '' && Number.isFinite(n) && n >= 0 ? r2(n) : undefined; };
const arr = v => (Array.isArray(v) ? v : v == null ? [] : [v]);
const PAY_MODES = ['cash', 'upi', 'bank'];

// Where to go back to after a form, plus a message (?msg=) or a "saved" flag (?ok=)
function back(req, res, fallback, q) {
  const b = S(req.body.back);
  const base = /^\/hardware(\/[\w\-\/]*)?(\?[^\s#]*)?$/.test(b) ? b : fallback;
  if (!q) return res.redirect(base);
  return res.redirect(base + (base.includes('?') ? '&' : '?') + q);
}
const refuse = (req, res, fallback, msg) => back(req, res, fallback, 'msg=' + encodeURIComponent(msg));

// A date (and maybe time) typed in a form, read as India time. Today's date without a time = now.
function whenFrom(v) {
  const s = S(v).trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) { const m = moment.tz(s, 'YYYY-MM-DDTHH:mm', TZ); return m.isValid() ? m.toDate() : null; }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    if (s === moment.tz(TZ).format('YYYY-MM-DD')) return new Date();
    const m = moment.tz(s + ' 12:00', 'YYYY-MM-DD HH:mm', TZ); return m.isValid() ? m.toDate() : null;
  }
  return s ? null : new Date();
}
function monthRange(q) {
  const m = /^\d{4}-\d{2}$/.test(S(q)) ? moment.tz(q + '-01', TZ) : moment.tz(TZ);
  const start = m.clone().startOf('month');
  return { key: start.format('YYYY-MM'), label: start.format('MMMM YYYY'), from: start.toDate(), to: start.clone().add(1, 'month').toDate(),
    prev: start.clone().subtract(1, 'month').format('YYYY-MM'), next: start.clone().add(1, 'month').format('YYYY-MM'),
    isCurrent: start.isSame(moment.tz(TZ), 'month') };
}
const fmtDay = d => moment(d).tz(TZ).format('D MMM YYYY');
const fmtWhen = d => moment(d).tz(TZ).format('D MMM YYYY, h:mm a');
const INR = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const rs = n => (n < 0 ? '−₹' : '₹') + INR.format(Math.abs(Number(n) || 0));   // ₹1,23,456.5
const qn = n => INR.format(Number(n) || 0);

// ---------- money maths for one bill ----------
// Rates include GST. The discount is shared over the lines by their value.
function billMath(s) {
  const lines = (s.lines || []).map(l => ({ ...l, amount: r2(l.qty * l.rate) }));
  const gross = r2(lines.reduce((a, l) => a + l.amount, 0));
  const disc = Math.min(r2(s.discount), gross);
  let cost = 0, taxable = 0, gst = 0;
  const byRate = {};
  lines.forEach(l => {
    const net = gross > 0 ? l.amount - disc * (l.amount / gross) : 0;
    const t = s.gstBill ? net / (1 + (l.gstRate || 0) / 100) : net;
    taxable += t; gst += net - t;
    cost += (Number(l.cost) || 0) * l.qty;
    if (s.gstBill) { const k = l.gstRate || 0; byRate[k] = byRate[k] || { rate: k, taxable: 0, gst: 0 }; byRate[k].taxable += t; byRate[k].gst += net - t; }
  });
  const total = Number.isFinite(s.total) ? s.total : Math.round(gross - disc);
  const roundOff = r2(total - (gross - disc));
  return {
    lines, gross, discount: disc, total, roundOff,
    taxable: r2(taxable), gst: r2(gst), gstRates: Object.values(byRate).map(x => ({ rate: x.rate, taxable: r2(x.taxable), gst: r2(x.gst) })).sort((a, b) => a.rate - b.rate),
    cost: r2(cost),
    profit: r2((s.gstBill ? taxable : gross - disc) + roundOff - cost),   // what the shop earns on the goods (GST goes to the government)
    due: r2(Math.max(0, total - (Number(s.paid) || 0)))
  };
}

async function nextBillNo() {
  const c = await HwCounter.findOneAndUpdate({ _id: 'sale' }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return c.seq;
}
const billNo = s => 'HW/' + s.no;
async function shopInfo() { return (await HwShop.findById('shop').lean()) || new HwShop().toObject(); }

// Money in hand by mode (cash / UPI / bank), from every shop money entry.
async function moneyInHand() {
  const rows = await HwMoney.aggregate([{ $group: { _id: { mode: '$mode', dir: '$dir' }, s: { $sum: '$amount' } } }]);
  const out = { cash: 0, upi: 0, bank: 0 };
  rows.forEach(r => { out[r._id.mode] = r2((out[r._id.mode] || 0) + (r._id.dir === 'in' ? r.s : -r.s)); });
  out.total = r2(out.cash + out.upi + out.bank);
  return out;
}
// What we still owe each supplier = their bills − what we paid them.
async function supplierDues() {
  const [sups, bought, paid] = await Promise.all([
    HwSupplier.find({}).sort({ name: 1 }).lean(),
    HwPurchase.aggregate([{ $match: { cancelled: false } }, { $group: { _id: '$supplier', s: { $sum: '$total' }, n: { $sum: 1 }, last: { $max: '$at' } } }]),
    HwMoney.aggregate([{ $match: { kind: 'supplier' } }, { $group: { _id: '$supplier', s: { $sum: '$amount' } } }])
  ]);
  const b = new Map(bought.map(x => [S(x._id), x])), p = new Map(paid.map(x => [S(x._id), x.s]));
  return sups.map(s => {
    const x = b.get(S(s._id)) || { s: 0, n: 0 };
    return { id: S(s._id), name: s.name, phone: s.phone || '', gstin: s.gstin || '', note: s.note || '', bought: r2(x.s), bills: x.n, last: x.last ? fmtDay(x.last) : '', paid: r2(p.get(S(s._id)) || 0), due: r2(x.s - (p.get(S(s._id)) || 0)) };
  });
}
// Best-selling items in a time range (by money taken).
async function topItems(from, to, limit) {
  const rows = await HwSale.aggregate([
    { $match: { cancelled: false, at: { $gte: from, $lt: to } } },
    { $unwind: '$lines' },
    { $addFields: { amt: { $multiply: ['$lines.qty', '$lines.rate'] } } },
    { $group: { _id: '$lines.item', name: { $last: '$lines.name' }, unit: { $last: '$lines.unit' }, qty: { $sum: '$lines.qty' }, amount: { $sum: '$amt' },
      // GST on GST bills goes to the government, so it is not earned
      net: { $sum: { $cond: ['$gstBill', { $divide: ['$amt', { $add: [1, { $divide: [{ $ifNull: ['$lines.gstRate', 0] }, 100] }] }] }, '$amt'] } },
      cost: { $sum: { $multiply: ['$lines.qty', { $ifNull: ['$lines.cost', 0] }] } } } },
    { $sort: { amount: -1 } }, { $limit: limit || 8 }
  ]);
  return rows.map(r => ({ name: r.name, unit: r.unit || '', qty: r2(r.qty), amount: r2(r.amount), earned: r2(r.net - r.cost) }));
}
// Sales, profit and expenses in a time range.
async function periodSummary(from, to) {
  const [sales, exp] = await Promise.all([
    HwSale.find({ cancelled: false, at: { $gte: from, $lt: to } }).lean(),
    HwMoney.aggregate([{ $match: { kind: 'expense', at: { $gte: from, $lt: to } } }, { $group: { _id: null, s: { $sum: '$amount' } } }])
  ]);
  let total = 0, profit = 0, gst = 0, cost = 0;
  sales.forEach(s => { const m = billMath(s); total += m.total; profit += m.profit; gst += m.gst; cost += m.cost; });
  const expenses = r2(exp[0] ? exp[0].s : 0);
  return { bills: sales.length, total: r2(total), profit: r2(profit), gst: r2(gst), cost: r2(cost), expenses, net: r2(profit - expenses) };
}

async function page(res, view, data) {
  let brand = 'TT Hardware';                       // the name in the top bar comes from Shop details
  try { brand = (data.shop || await shopInfo()).name || brand; } catch (e) { console.error('Shop name:', e.message); }
  res.render('hw/' + view, Object.assign({ brand, fmtDay, fmtWhen, rs, qn, MODES, UNITS, GST_RATES, MONEY_KINDS, EXPENSE_TYPES, msg: '', ok: '' }, data));
}
const flash = req => ({ msg: text(req.query.msg, 300), ok: text(req.query.ok, 40) });

// The contractor list is shared with the other business; here it opens in the shop's look
require('./contractorRoutes').mount(router, '/hardware/contractors', only, (req, res, data) => page(res, 'contractors', Object.assign({ tab: 'contractors', title: 'Contractors', heading: 'Contractors' }, data)));

// ====================== Its own sign-in and log out ======================
router.get('/hardware/login', async (req, res, next) => {
  try {
    if (access.can(req, 'hardware')) return res.redirect('/hardware');
    res.render('hw/login', { brand: (await shopInfo()).name || 'TT Hardware', error: req.query.wrong === '1' ? 'The username or password is wrong. Please try again.' : req.query.no === '1' ? 'This login cannot open the shop. Please ask the owner.' : '', signedOut: req.query.signedout === '1' });
  } catch (e) { next(e); }
});
router.post('/hardware/login', (req, res, next) => {
  passport.authenticate('local', (err, user) => {
    if (err) return next(err);
    if (!user) return res.redirect('/hardware/login?wrong=1');
    if (!access.can({ user, isAuthenticated: () => true }, 'hardware')) return res.redirect('/hardware/login?no=1');
    req.logIn(user, e => (e ? next(e) : res.redirect('/hardware')));
  })(req, res, next);
});
router.get('/hardware/logout', (req, res, next) => { req.logout(e => (e ? next(e) : res.redirect('/hardware/login?signedout=1'))); });

// ====================== Home ======================
router.get('/hardware', only, async (req, res, next) => {
  try {
    const now = moment.tz(TZ);
    const monthFrom = now.clone().startOf('month').toDate(), monthTo = now.clone().add(1, 'month').startOf('month').toDate();
    const [shop, today, month, cash, top, sups, items, recent, itemCount] = await Promise.all([
      shopInfo(),
      periodSummary(now.clone().startOf('day').toDate(), now.clone().endOf('day').toDate()),
      periodSummary(monthFrom, monthTo),
      moneyInHand(), topItems(monthFrom, monthTo, 8), supplierDues(),
      HwItem.find({ active: true }).sort({ name: 1 }).lean(),
      HwSale.find({}).sort({ at: -1 }).limit(8).lean(),
      HwItem.countDocuments({})
    ]);
    const low = items.filter(i => i.stock < 0 || (i.lowAt > 0 && i.stock <= i.lowAt));
    const noPrice = items.filter(i => !(i.sellPrice > 0));
    const stockValue = r2(items.reduce((a, i) => a + Math.max(0, i.stock) * (i.buyPrice || 0), 0));
    page(res, 'home', Object.assign(flash(req), {
      shop, today, month, monthLabel: now.format('MMMM'), cash, stockValue, itemCount,
      top,
      sups: sups.filter(s => s.due > 0).sort((a, b) => b.due - a.due), supTotal: r2(sups.reduce((a, s) => a + Math.max(0, s.due), 0)),
      low, noPrice,
      recent: recent.map(s => ({ id: S(s._id), no: billNo(s), customer: s.customer || 'Walk-in customer', at: fmtWhen(s.at), total: s.total, mode: MODES[s.mode] || '', cancelled: s.cancelled })),
      setup: { shop: !!(shop.address || shop.phone), items: itemCount > 0, purchase: (await HwPurchase.countDocuments({})) > 0 }
    }));
  } catch (e) { next(e); }
});

// ====================== Shop details ======================
router.get('/hardware/shop', only, async (req, res, next) => {
  try { page(res, 'shop', Object.assign(flash(req), { shop: await shopInfo() })); } catch (e) { next(e); }
});
router.post('/hardware/shop', only, async (req, res, next) => {
  try {
    const b = req.body;
    const name = text(b.name, 80);
    if (!name) return refuse(req, res, '/hardware/shop', 'Please write the shop name.');
    await HwShop.updateOne({ _id: 'shop' }, { $set: {
      name, tagline: text(b.tagline, 120), address: text(b.address, 300), phone: text(b.phone, 60),
      gstin: text(b.gstin, 20).toUpperCase(), billFooter: text(b.billFooter, 300)
    } }, { upsert: true });
    res.redirect('/hardware/shop?ok=1');
  } catch (e) { next(e); }
});

// ====================== Items & stock ======================
function itemFields(b) {
  const f = {
    name: text(b.name, 100), category: text(b.category, 60),
    unit: UNITS.includes(S(b.unit)) ? S(b.unit) : 'pcs',
    buyPrice: num(b.buyPrice) || 0, sellPrice: num(b.sellPrice) || 0,
    gstRate: GST_RATES.includes(Number(b.gstRate)) ? Number(b.gstRate) : 18,
    hsn: text(b.hsn, 12), lowAt: num(b.lowAt) || 0
  };
  return f;
}
router.get('/hardware/items', only, async (req, res, next) => {
  try {
    const showOld = req.query.all === '1';
    const items = await HwItem.find(showOld ? {} : { active: true }).sort({ category: 1, name: 1 }).lean();
    const cats = [...new Set(items.map(i => i.category).filter(Boolean))].sort();
    const value = r2(items.reduce((a, i) => a + Math.max(0, i.stock) * (i.buyPrice || 0), 0));
    page(res, 'items', Object.assign(flash(req), {
      items: items.map(i => Object.assign(i, { id: S(i._id), low: i.stock < 0 || (i.lowAt > 0 && i.stock <= i.lowAt), margin: i.sellPrice > 0 && i.buyPrice > 0 ? Math.round((i.sellPrice / (1 + (i.gstRate || 0) / 100) - i.buyPrice) / i.buyPrice * 100) : null })),
      cats, value, showOld, inactive: showOld ? 0 : await HwItem.countDocuments({ active: false })
    }));
  } catch (e) { next(e); }
});
router.post('/hardware/items', only, async (req, res, next) => {
  try {
    const f = itemFields(req.body);
    if (!f.name) return refuse(req, res, '/hardware/items', 'Please write the item name.');
    if (await HwItem.exists({ key: rawKey(f.name) })) return refuse(req, res, '/hardware/items', `"${f.name}" is already in the list.`);
    f.stock = num(req.body.stock) || 0;
    f.by = req.user._id;
    await HwItem.create(f);
    back(req, res, '/hardware/items', 'ok=added');
  } catch (e) { next(e); }
});
router.post('/hardware/items/:id', only, async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, '/hardware/items', 'Item not found.');
    const f = itemFields(req.body);
    if (!f.name) return refuse(req, res, '/hardware/items', 'Please write the item name.');
    const clash = await HwItem.findOne({ key: rawKey(f.name), _id: { $ne: req.params.id } }).lean();
    if (clash) return refuse(req, res, '/hardware/items', `Another item is already called "${clash.name}".`);
    const set = Object.assign(f, { key: rawKey(f.name), active: req.body.active !== '0' });
    // stock counted in the shop: replaces what the software thinks
    const counted = S(req.body.stock).trim() === '' ? undefined : Number(S(req.body.stock).replace(/[,\s]/g, ''));
    if (Number.isFinite(counted)) set.stock = r2(counted);
    const r = await HwItem.updateOne({ _id: req.params.id }, { $set: set });
    if (!r.matchedCount) return refuse(req, res, '/hardware/items', 'Item not found.');
    back(req, res, '/hardware/items', 'ok=1');
  } catch (e) { next(e); }
});
router.post('/hardware/items/:id/delete', only, async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, '/hardware/items', 'Item not found.');
    const used = await HwSale.exists({ 'lines.item': req.params.id }) || await HwPurchase.exists({ 'lines.item': req.params.id });
    if (used) {   // keep it for old bills, just hide it
      await HwItem.updateOne({ _id: req.params.id }, { $set: { active: false } });
      return back(req, res, '/hardware/items', 'ok=hidden');
    }
    await HwItem.deleteOne({ _id: req.params.id });
    back(req, res, '/hardware/items', 'ok=deleted');
  } catch (e) { next(e); }
});

// ====================== Suggested items (only Loveleen, until the plan is final) ======================
const onlyPlan = access.only('hardwarePlan');
router.get('/hardware/suggested', onlyPlan, async (req, res, next) => {
  try {
    const saved = new Map((await HwPlan.find({}).lean()).map(p => [p._id, p]));
    const best = new Map((await shopPrices()).map(g => [rawKey(g.item) + '|' + g.unit, g.shops[0]]));
    const rows = SUG.all.map(i => {
      const p = saved.get(i.id) || {};
      return Object.assign({}, i, { best: best.get(rawKey(i.name) + '|' + i.unit), status: p.status || '', guess: i.price, ownPrice: p.price != null, qty: p.qty != null ? p.qty : i.qty, price: p.price != null ? p.price : i.price });
    });
    page(res, 'suggested', Object.assign(flash(req), { avoid: SUG.AVOID, groups: SUG.GROUPS.map(g => Object.assign({}, g, { items: rows.filter(r => r.group === g.id) })) }));
  } catch (e) { next(e); }
});
// One row is saved at a time, as soon as it is changed on the page.
router.post('/hardware/suggested/:id', onlyPlan, async (req, res, next) => {
  try {
    const it = SUG.byId.get(req.params.id);
    if (!it) return res.status(404).json({ error: 'Item not found.' });
    const status = S(req.body.status), qty = num(req.body.qty), blank = S(req.body.price).trim() === '', price = num(req.body.price);
    if (!['', 'yes', 'no'].includes(status)) return res.status(400).json({ error: 'Choose Yes or No.' });
    if (qty === undefined || qty > 100000) return res.status(400).json({ error: 'The quantity is not right.' });
    if (!blank && (price === undefined || price > 1000000)) return res.status(400).json({ error: 'The price is not right.' });
    const own = !blank && (req.body.ownPrice === '1' || price !== it.price);
    const up = { $set: { status, qty, by: req.user._id } };
    if (own) up.$set.price = price; else up.$unset = { price: 1 };   // empty box = back to the guess
    await HwPlan.updateOne({ _id: it.id }, up, { upsert: true });
    res.json({ ok: true, price: own ? price : it.price, ownPrice: own });
  } catch (e) { next(e); }
});

// ====================== Shop prices: what each item costs at different shops (only Loveleen, until the plan is final) ======================
// One group for each item: every shop's newest price, the cheapest first (GST added where the shop did not include it)
async function shopPrices() {
  const groups = new Map();
  (await HwPrice.find({}).sort({ createdAt: -1, _id: -1 }).lean()).forEach(p => {
    if (!groups.has(p.key)) groups.set(p.key, { item: p.item, unit: p.unit, shops: new Map() });
    const g = groups.get(p.key), one = { id: S(p._id), shop: p.shop, phone: p.phone || '', price: p.price, gst: p.gst || 0, full: r2(p.price * (1 + (p.gst || 0) / 100)), note: p.note || '', day: fmtDay(p.createdAt) };
    if (!g.shops.has(p.shopKey)) g.shops.set(p.shopKey, Object.assign(one, { before: [] }));
    else g.shops.get(p.shopKey).before.push(one);
  });
  return [...groups.values()].map(g => ({ item: g.item, unit: g.unit, shops: [...g.shops.values()].sort((a, b) => a.full - b.full) }));
}
router.get('/hardware/prices', onlyPlan, async (req, res, next) => {
  try {
    const photos = new Map((await HwPhoto.find({}).select('updatedAt').lean()).map(p => [p._id, +p.updatedAt]));
    const list = await shopPrices(), items = await HwItem.find({ active: true }).select('name unit').lean(), sups = await HwSupplier.find({}).select('name phone').lean();
    list.forEach(g => { const v = photos.get(rawKey(g.item)); g.photo = v ? '/hardware/prices/photo?item=' + encodeURIComponent(g.item) + '&v=' + v : ''; });
    const shops = new Map();
    sups.forEach(s => shops.set(rawKey(s.name), { name: s.name, phone: s.phone || '' }));
    list.forEach(g => g.shops.forEach(s => { const k = rawKey(s.shop), o = shops.get(k); if (!o || (!o.phone && s.phone)) shops.set(k, { name: s.shop, phone: s.phone }); }));
    const names = new Map();
    SUG.all.concat(items).concat(list.map(g => ({ name: g.item, unit: g.unit }))).forEach(i => names.set(rawKey(i.name), { name: i.name, unit: i.unit }));
    // To ask: every item of the list with the shops that already told a rate
    const told = new Map(); list.forEach(g => { const k = rawKey(g.item); told.set(k, (told.get(k) || []).concat(g.shops.map(s => ({ shop: s.shop, full: s.full, unit: g.unit })))); });
    const asks = (await HwAsk.find({}).sort({ order: 1, createdAt: 1 }).lean()).map(a => ({ id: S(a._id), item: a.item, unit: a.unit, note: a.note || '', rates: told.get(a.key) || [] }));
    asks.forEach(a => { if (!names.has(rawKey(a.item))) names.set(rawKey(a.item), { name: a.item, unit: a.unit }); });
    const last = isId(req.query.saved) ? await HwPrice.findById(req.query.saved).lean() : null;
    page(res, 'prices', Object.assign(flash(req), { list: list.sort((a, b) => a.item.localeCompare(b.item)), last, asks, shops: [...shops.values()].sort((a, b) => a.name.localeCompare(b.name)), names: [...names.values()].sort((a, b) => a.name.localeCompare(b.name)) }));
  } catch (e) { next(e); }
});
router.post('/hardware/prices', onlyPlan, async (req, res, next) => {
  try {
    const b = req.body, no = m => refuse(req, res, '/hardware/prices', m);
    const f = { shop: text(b.shop, 80), phone: S(b.phone).replace(/[^\d+]/g, '').slice(0, 15), item: text(b.item, 100), unit: UNITS.includes(b.unit) ? b.unit : 'pcs', price: num(b.price), gst: b.extra === '1' ? num(b.gst) || 0 : 0, note: text(b.note, 160), by: req.user._id };
    if (!f.shop) return no('Please write the shop name.');
    if (!f.item) return no('Please write the item.');
    if (!(f.price > 0) || f.price > 1e7) return no('Please write the price as a number.');
    if (!GST_RATES.includes(f.gst)) return no('Please choose the GST.');
    const p = await HwPrice.create(f);
    res.redirect('/hardware/prices?saved=' + p._id);
  } catch (e) { next(e); }
});
// The list of items still to ask
router.post('/hardware/ask', onlyPlan, async (req, res, next) => {
  try {
    const f = { item: text(req.body.item, 100), unit: UNITS.includes(req.body.unit) ? req.body.unit : 'pcs', note: text(req.body.note, 160), by: req.user._id };
    if (!rawKey(f.item)) return refuse(req, res, '/hardware/prices', 'Please write the item to ask.');
    if (await HwAsk.exists({ key: rawKey(f.item) })) return refuse(req, res, '/hardware/prices', f.item + ' is already in the To ask list.');
    await HwAsk.create(f);
    res.redirect('/hardware/prices?ok=ask');
  } catch (e) { if (e && e.code === 11000) return refuse(req, res, '/hardware/prices', 'This item is already in the To ask list.'); next(e); }
});
router.post('/hardware/ask/:id/delete', onlyPlan, async (req, res, next) => {
  try { if (isId(req.params.id)) await HwAsk.deleteOne({ _id: req.params.id }); res.redirect('/hardware/prices?ok=askgone'); } catch (e) { next(e); }
});
// The photo of an item: sent as a small JPEG, one per item whatever the shop
router.get('/hardware/prices/photo', onlyPlan, async (req, res, next) => {
  try {
    const p = await HwPhoto.findById(rawKey(text(req.query.item, 100))).lean();
    if (!p) return res.status(404).end();
    res.set({ 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000' }).end(Buffer.from(p.jpg.buffer || p.jpg));
  } catch (e) { next(e); }
});
router.post('/hardware/prices/photo', onlyPlan, bodyParser.raw({ type: 'image/jpeg', limit: '800kb' }), async (req, res, next) => {
  try {
    const key = rawKey(text(req.query.item, 100)), jpg = req.body;
    if (!key) return res.status(400).json({ error: 'Please write the item first.' });
    if (!Buffer.isBuffer(jpg) || jpg.length < 100 || jpg.readUIntBE(0, 3) !== 0xffd8ff) return res.status(400).json({ error: 'This is not a photo.' });
    await HwPhoto.updateOne({ _id: key }, { $set: { jpg, by: req.user._id } }, { upsert: true });
    res.json({ ok: true });
  } catch (e) { next(e); }
});
router.post('/hardware/prices/photo/delete', onlyPlan, async (req, res, next) => {
  try { await HwPhoto.deleteOne({ _id: rawKey(text(req.query.item, 100)) }); res.json({ ok: true }); } catch (e) { next(e); }
});
router.post('/hardware/prices/:id/delete', onlyPlan, async (req, res, next) => {
  try { if (isId(req.params.id)) await HwPrice.deleteOne({ _id: req.params.id }); res.redirect('/hardware/prices?ok=deleted'); } catch (e) { next(e); }
});

// ====================== Bills (sales) ======================
const itemsForForm = async () => (await HwItem.find({ active: true }).sort({ name: 1 }).lean())
  .map(i => ({ id: S(i._id), name: i.name, unit: i.unit, rate: i.sellPrice || 0, gst: i.gstRate || 0, stock: i.stock, buy: i.buyPrice || 0 }));

router.get('/hardware/bill/new', only, async (req, res, next) => {
  try {
    const recentCust = await HwSale.aggregate([{ $match: { customer: { $nin: [null, ''] } } }, { $sort: { at: -1 } }, { $group: { _id: '$customer', phone: { $first: '$phone' }, gstin: { $first: '$custGstin' } } }, { $limit: 300 }]);
    page(res, 'billnew', Object.assign(flash(req), { items: await itemsForForm(), customers: recentCust.map(c => ({ name: c._id, phone: c.phone || '', gstin: c.gstin || '' })), now: moment.tz(TZ).format('YYYY-MM-DDTHH:mm') }));
  } catch (e) { next(e); }
});

router.post('/hardware/bills', only, async (req, res, next) => {
  const fail = m => refuse(req, res, '/hardware/bill/new', m);
  try {
    const b = req.body;
    const names = arr(b.itemName), qtys = arr(b.qty), rates = arr(b.rate);
    const wanted = [];
    for (let i = 0; i < names.length; i++) {
      const name = text(names[i], 100); if (!name && !S(qtys[i]).trim()) continue;
      const qty = num(qtys[i]), rate = num(rates[i]);
      if (!name) return fail(`Line ${i + 1}: which item?`);
      if (!(qty > 0)) return fail(`${name}: please write how many.`);
      if (rate === undefined) return fail(`${name}: please write the rate.`);
      wanted.push({ name, qty, rate });
    }
    if (!wanted.length) return fail('Add at least one item to the bill.');
    const found = await HwItem.find({ key: { $in: wanted.map(w => rawKey(w.name)) } }).lean();
    const byKey = new Map(found.map(i => [i.key, i]));
    const missing = wanted.filter(w => !byKey.has(rawKey(w.name))).map(w => w.name);
    if (missing.length) return fail(`Not in the item list: ${missing.join(', ')}. Add ${missing.length > 1 ? 'them' : 'it'} in Items first (or record a purchase).`);
    const lines = wanted.map(w => { const it = byKey.get(rawKey(w.name)); return { item: it._id, name: it.name, unit: it.unit, qty: w.qty, rate: w.rate, gstRate: it.gstRate || 0, hsn: it.hsn || '', cost: it.buyPrice || 0 }; });
    const gross = r2(lines.reduce((a, l) => a + l.qty * l.rate, 0));
    const discount = Math.min(num(b.discount) || 0, gross);
    const total = Math.round(gross - discount);
    // No udhaar at TT Hardware: every bill is paid in full when it is made.
    const payMode = S(b.mode);
    if (!PAY_MODES.includes(payMode)) return fail('How did they pay: cash, UPI or bank?');
    const at = whenFrom(b.at);
    if (!at) return fail('The bill date is not right.');
    const gstBill = b.gstBill === '1';

    const sale = await HwSale.create({
      no: await nextBillNo(), at, customer: text(b.customer, 80), phone: text(b.phone, 20), custGstin: gstBill ? text(b.custGstin, 20) : '',
      gstBill, lines, discount, total, paid: total, mode: payMode, note: text(b.note, 300), by: req.user._id
    });
    await HwItem.bulkWrite(lines.map(l => ({ updateOne: { filter: { _id: l.item }, update: { $inc: { stock: -l.qty } } } })));
    if (total > 0) await HwMoney.create({ at, dir: 'in', kind: 'sale', amount: total, mode: payMode, sale: sale._id, note: billNo(sale) + (sale.customer ? ' · ' + sale.customer : ''), by: req.user._id });
    res.redirect('/hardware/bill/' + sale._id + '?ok=new');
  } catch (e) { next(e); }
});

router.get('/hardware/bills', only, async (req, res, next) => {
  try {
    const m = monthRange(req.query.month);
    const q = text(req.query.q, 60);
    const find = { at: { $gte: m.from, $lt: m.to } };
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const no = Number(q.replace(/^hw\/?/i, ''));
      find.$or = [{ customer: rx }, { phone: rx }, { 'lines.name': rx }].concat(Number.isInteger(no) && no > 0 ? [{ no }] : []);
    }
    const sales = await HwSale.find(find).sort({ at: -1 }).limit(500).lean();
    const rows = sales.map(s => { const mm = billMath(s); return { id: S(s._id), no: billNo(s), at: fmtWhen(s.at), customer: s.customer || '', phone: s.phone || '', items: s.lines.length, first: s.lines.slice(0, 3).map(l => `${l.name} × ${l.qty}`).join(', ') + (s.lines.length > 3 ? '…' : ''), total: s.total, mode: s.mode || 'cash', profit: mm.profit, gstBill: s.gstBill, cancelled: s.cancelled }; });
    const live = rows.filter(r => !r.cancelled);
    const byMode = { cash: 0, upi: 0, bank: 0 };
    live.forEach(r => { byMode[r.mode] = r2((byMode[r.mode] || 0) + r.total); });
    page(res, 'bills', Object.assign(flash(req), { m, q, rows, sum: { total: r2(live.reduce((a, r) => a + r.total, 0)), byMode, profit: r2(live.reduce((a, r) => a + r.profit, 0)), n: live.length } }));
  } catch (e) { next(e); }
});

router.get('/hardware/bill/:id', only, async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return next('route');
    const s = await HwSale.findById(req.params.id).lean();
    if (!s) return next('route');
    const [shop, pays] = await Promise.all([shopInfo(), HwMoney.find({ sale: s._id }).sort({ at: 1 }).lean()]);
    res.render('hw/bill', Object.assign(flash(req), { s, no: billNo(s), m: billMath(s), shop, pays, rs, qn, MODES, MONEY_KINDS, fmtDay, fmtWhen, now: moment.tz(TZ).format('YYYY-MM-DD') }));
  } catch (e) { next(e); }
});

// Cancel a bill: the items go back into stock, money taken is shown as refunded.
router.post('/hardware/bill/:id/cancel', only, async (req, res, next) => {
  try {
    const id = req.params.id, home = '/hardware/bill/' + id;
    if (!isId(id)) return refuse(req, res, '/hardware/bills', 'Bill not found.');
    const s = await HwSale.findOneAndUpdate({ _id: id, cancelled: false }, { $set: { cancelled: true, cancelledAt: new Date() } }, { new: true });
    if (!s) return refuse(req, res, home, 'This bill is already cancelled.');
    await HwItem.bulkWrite(s.lines.filter(l => l.item).map(l => ({ updateOne: { filter: { _id: l.item }, update: { $inc: { stock: l.qty } } } })));
    const got = await HwMoney.aggregate([{ $match: { sale: s._id } }, { $group: { _id: '$mode', s: { $sum: { $cond: [{ $eq: ['$dir', 'in'] }, '$amount', { $multiply: ['$amount', -1] }] } } } }]);
    for (const g of got) if (g.s > 0) await HwMoney.create({ at: new Date(), dir: 'out', kind: 'refund', amount: r2(g.s), mode: g._id, sale: s._id, note: billNo(s) + ' cancelled', by: req.user._id });
    back(req, res, home, 'ok=cancelled');
  } catch (e) { next(e); }
});

// ====================== Purchases & suppliers ======================
router.get('/hardware/purchases', only, async (req, res, next) => {
  try {
    const m = monthRange(req.query.month);
    const [list, sups, items] = await Promise.all([
      HwPurchase.find({ at: { $gte: m.from, $lt: m.to } }).sort({ at: -1 }).lean(),
      supplierDues(), itemsForForm()
    ]);
    const live = list.filter(p => !p.cancelled);
    page(res, 'purchases', Object.assign(flash(req), {
      m, sups, items, today: moment.tz(TZ).format('YYYY-MM-DD'),
      list: list.map(p => ({ id: S(p._id), at: fmtDay(p.at), supplier: p.supplierName, billNo: p.billNo || '', lines: p.lines, extra: p.extra || 0, total: p.total, note: p.note || '', cancelled: p.cancelled })),
      monthTotal: r2(live.reduce((a, p) => a + p.total, 0))
    }));
  } catch (e) { next(e); }
});

async function supplierByName(name, extra, userId) {
  const key = rawKey(name);
  let s = await HwSupplier.findOne({ key });
  if (!s) s = await HwSupplier.create(Object.assign({ name, by: userId }, extra || {}));
  return s;
}

router.post('/hardware/purchases', only, async (req, res, next) => {
  const fail = m => refuse(req, res, '/hardware/purchases', m);
  try {
    const b = req.body;
    const supName = text(b.supplier, 80);
    if (!supName) return fail('Which supplier?');
    const names = arr(b.itemName), qtys = arr(b.qty), rates = arr(b.rate), units = arr(b.unit);
    const wanted = [];
    for (let i = 0; i < names.length; i++) {
      const name = text(names[i], 100); if (!name && !S(qtys[i]).trim()) continue;
      const qty = num(qtys[i]), rate = num(rates[i]);
      if (!name) return fail(`Line ${i + 1}: which item?`);
      if (!(qty > 0)) return fail(`${name}: please write how many.`);
      if (rate === undefined) return fail(`${name}: please write the buying rate.`);
      wanted.push({ name, qty, rate, unit: UNITS.includes(S(units[i])) ? S(units[i]) : 'pcs' });
    }
    if (!wanted.length) return fail('Add at least one item.');
    const at = whenFrom(b.at); if (!at) return fail('The date is not right.');
    const extra = num(b.extra) || 0;
    const total = r2(wanted.reduce((a, w) => a + w.qty * w.rate, 0) + extra);
    const paid = num(b.paid) || 0;
    if (paid > total) return fail(`Paid now (₹${paid}) is more than the bill (₹${total}).`);

    const sup = await supplierByName(supName, {}, req.user._id);
    const lines = [];
    let newItems = 0;
    for (const w of wanted) {
      let it = await HwItem.findOne({ key: rawKey(w.name) });
      if (!it) { it = await HwItem.create({ name: w.name, unit: w.unit, buyPrice: w.rate, stock: 0, by: req.user._id }); newItems++; }
      lines.push({ item: it._id, name: it.name, unit: it.unit, qty: w.qty, rate: w.rate });
    }
    const p = await HwPurchase.create({ at, supplier: sup._id, supplierName: sup.name, billNo: text(b.billNo, 40), lines, extra, total, note: text(b.note, 300), by: req.user._id });
    await HwItem.bulkWrite(lines.map(l => ({ updateOne: { filter: { _id: l.item }, update: { $inc: { stock: l.qty }, $set: { buyPrice: l.rate, active: true } } } })));
    if (paid > 0) await HwMoney.create({ at, dir: 'out', kind: 'supplier', amount: paid, mode: PAY_MODES.includes(S(b.mode)) ? S(b.mode) : 'cash', supplier: sup._id, purchase: p._id, note: sup.name + (p.billNo ? ' · bill ' + p.billNo : ''), by: req.user._id });
    back(req, res, '/hardware/purchases', 'ok=' + (newItems ? 'newitems' : 'purchase'));
  } catch (e) { next(e); }
});

router.post('/hardware/purchase/:id/cancel', only, async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, '/hardware/purchases', 'Purchase not found.');
    const p = await HwPurchase.findOneAndUpdate({ _id: req.params.id, cancelled: false }, { $set: { cancelled: true } }, { new: true });
    if (!p) return refuse(req, res, '/hardware/purchases', 'Already cancelled.');
    await HwItem.bulkWrite(p.lines.filter(l => l.item).map(l => ({ updateOne: { filter: { _id: l.item }, update: { $inc: { stock: -l.qty } } } })));
    back(req, res, '/hardware/purchases', 'ok=pcancelled');
  } catch (e) { next(e); }
});

router.post('/hardware/suppliers', only, async (req, res, next) => {
  try {
    const name = text(req.body.name, 80);
    if (!name) return refuse(req, res, '/hardware/purchases', 'Please write the supplier name.');
    const f = { phone: text(req.body.phone, 40), gstin: text(req.body.gstin, 20), note: text(req.body.note, 200) };
    const id = S(req.body.id);
    if (isId(id)) {
      const clash = await HwSupplier.findOne({ key: rawKey(name), _id: { $ne: id } }).lean();
      if (clash) return refuse(req, res, '/hardware/purchases', `Another supplier is already called "${clash.name}".`);
      await HwSupplier.updateOne({ _id: id }, { $set: Object.assign(f, { name, key: rawKey(name) }) });
      await HwPurchase.updateMany({ supplier: id }, { $set: { supplierName: (await HwSupplier.findById(id).lean()).name } });
    } else {
      if (await HwSupplier.exists({ key: rawKey(name) })) return refuse(req, res, '/hardware/purchases', `"${name}" is already a supplier.`);
      await HwSupplier.create(Object.assign(f, { name, by: req.user._id }));
    }
    back(req, res, '/hardware/purchases', 'ok=supplier');
  } catch (e) { next(e); }
});

router.post('/hardware/suppliers/:id/pay', only, async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, '/hardware/purchases', 'Supplier not found.');
    const sup = await HwSupplier.findById(req.params.id).lean();
    if (!sup) return refuse(req, res, '/hardware/purchases', 'Supplier not found.');
    const amount = num(req.body.amount);
    if (!(amount > 0)) return refuse(req, res, '/hardware/purchases', 'Please write the amount paid.');
    const at = whenFrom(req.body.at); if (!at) return refuse(req, res, '/hardware/purchases', 'The date is not right.');
    await HwMoney.create({ at, dir: 'out', kind: 'supplier', amount, mode: PAY_MODES.includes(S(req.body.mode)) ? S(req.body.mode) : 'cash', supplier: sup._id, note: sup.name + (text(req.body.note, 200) ? ' · ' + text(req.body.note, 200) : ''), by: req.user._id });
    back(req, res, '/hardware/purchases', 'ok=paid');
  } catch (e) { next(e); }
});

// ====================== Money & profit ======================
const MANUAL_KINDS = ['expense', 'owner_in', 'owner_out', 'other_in'];
router.get('/hardware/money', only, async (req, res, next) => {
  try {
    const m = monthRange(req.query.month);
    const [entries, cash, sum] = await Promise.all([
      HwMoney.find({ at: { $gte: m.from, $lt: m.to } }).sort({ at: -1 }).lean(),
      moneyInHand(), periodSummary(m.from, m.to)
    ]);
    // last 6 months, for the profit table
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const st = moment.tz(m.key + '-01', TZ).subtract(i, 'months');
      const ps = await periodSummary(st.toDate(), st.clone().add(1, 'month').toDate());
      months.push(Object.assign(ps, { key: st.format('YYYY-MM'), label: st.format('MMM YYYY') }));
    }
    const inSum = r2(entries.filter(e => e.dir === 'in').reduce((a, e) => a + e.amount, 0));
    const outSum = r2(entries.filter(e => e.dir === 'out').reduce((a, e) => a + e.amount, 0));
    const expByType = {};
    entries.filter(e => e.kind === 'expense').forEach(e => { const k = e.expenseType || 'Other'; expByType[k] = r2((expByType[k] || 0) + e.amount); });
    page(res, 'money', Object.assign(flash(req), {
      m, cash, sum, months, inSum, outSum, expByType, today: moment.tz(TZ).format('YYYY-MM-DD'), MANUAL_KINDS,
      entries: entries.map(e => Object.assign(e, { id: S(e._id), when: fmtWhen(e.at), manual: MANUAL_KINDS.includes(e.kind) }))
    }));
  } catch (e) { next(e); }
});
router.post('/hardware/money', only, async (req, res, next) => {
  try {
    const kind = S(req.body.kind);
    if (!MANUAL_KINDS.includes(kind)) return refuse(req, res, '/hardware/money', 'Please choose what this money is for.');
    const amount = num(req.body.amount);
    if (!(amount > 0)) return refuse(req, res, '/hardware/money', 'Please write the amount.');
    const at = whenFrom(req.body.at); if (!at) return refuse(req, res, '/hardware/money', 'The date is not right.');
    const expenseType = kind === 'expense' ? (EXPENSE_TYPES.includes(S(req.body.expenseType)) ? S(req.body.expenseType) : 'Other') : undefined;
    await HwMoney.create({ at, dir: MONEY_KINDS[kind].dir, kind, amount, mode: PAY_MODES.includes(S(req.body.mode)) ? S(req.body.mode) : 'cash', expenseType, note: text(req.body.note, 200), by: req.user._id });
    back(req, res, '/hardware/money', 'ok=1');
  } catch (e) { next(e); }
});
router.post('/hardware/money/:id/delete', only, async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, '/hardware/money', 'Entry not found.');
    const r = await HwMoney.deleteOne({ _id: req.params.id, kind: { $in: MANUAL_KINDS } });
    if (!r.deletedCount) return refuse(req, res, '/hardware/money', 'Only entries written on this page can be deleted. Bill and supplier money changes with the bill.');
    back(req, res, '/hardware/money', 'ok=deleted');
  } catch (e) { next(e); }
});

module.exports = router;
module.exports.billMath = billMath;
