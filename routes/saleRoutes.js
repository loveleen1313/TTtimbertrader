// Sales: the list (/saleall), changing one (/saleedit/<id>) and deleting one.
// The money of a sale is its own entry in Money in/out (sale.moneyreceipt), so a change here changes that entry too.
const express = require('express');
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const Sale = require('./Sale');
const Item = require('./product');
const Charge = require('./additionalcharges');
const Money = require('./moneyinandout');
const Daybook = require('./daybook');

const router = express.Router();
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
const PAGE = 60, MODES = { cash: 'Cash', paytm: 'Paytm', pending: 'Pending' };
const text = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const num = v => { const s = String(v == null ? '' : v).replace(/[,₹\s]/g, ''); return s === '' ? NaN : Math.round(Number(s) * 100) / 100; };
const rs = n => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const modeName = m => MODES[String(m || '').trim().toLowerCase()] || text(m, 20) || 'Cash';
const totalOf = s => Math.round(((s.items || []).reduce((a, i) => a + (i.quantity || 0) * (i.price || 0), 0) + (s.additionalcharges || []).reduce((a, c) => a + (Number(c.additionalchargesCost) || 0), 0)) * 100) / 100;
const linesOf = s => (s.items || []).map(i => i.itemName + ' ' + i.quantity).join(', ');
const commentOf = (no, name) => 'Sale receipt ' + no + ' ' + name;   // as a new sale writes it
const find = id => (mongoose.isValidObjectId(id) ? Sale.findById(id).populate('additionalcharges').populate('moneyreceipt') : null);
// What the open form was made from: if somebody changed the sale or its money meanwhile, nothing is written over
const stateOf = s => [+new Date(s.updatedAt || 0), ...s.moneyreceipt.map(m => [m._id, m.amount, m.modeofpayment].join('/'))].join('|');

router.get('/saleall', isLoggedIn, async (req, res) => {
  const q = text(req.query.q, 60), n = Math.min(Math.max(parseInt(req.query.n, 10) || PAGE, PAGE), 3000);
  const words = q.split(' ').filter(Boolean).map(w => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  const where = words.length ? { $and: words.map(w => ({ $or: ['saleNo', 'name', 'phone', 'address', 'gstNumber', 'items.itemName'].map(f => ({ [f]: w })) })) } : {};
  const [rows, count] = await Promise.all([Sale.find(where).sort({ _id: -1 }).limit(n).populate('additionalcharges').populate('moneyreceipt').lean(), Sale.countDocuments(where)]);
  if (!q && n === PAGE) Daybook.create({ daybookinandout: 'All sale records opened. Total entries: ' + count, Dateandtimedaybook: new Date(), maker: req.user.username }).catch(e => console.error('daybook', e.message));
  const sales = rows.map(s => {
    const money = (s.moneyreceipt || []).filter(Boolean), total = totalOf(s), got = Math.round(money.reduce((a, m) => a + (m.amount || 0), 0) * 100) / 100, pending = money.some(m => modeName(m.modeofpayment) === 'Pending');
    return { ...s, id: String(s._id), when: moment.utc(s.date), total, got, lines: linesOf(s), none: !money.length, pending, same: Math.abs(got - total) < 0.01, mode: money.length ? modeName(money[0].modeofpayment) : '' };
  });
  const saved = mongoose.isValidObjectId(req.query.saved) && await Sale.findById(req.query.saved).select('saleNo').lean();
  res.render('saleall', { sales, count, q, more: count > rows.length ? n + PAGE * 3 : 0, rs, said: saved ? 'Sale ' + (saved.saleNo || '') + ' is saved.' : req.query.deleted ? 'The sale is deleted.' : '' });
});

router.get('/saleedit/:id', isLoggedIn, async (req, res) => {
  const s = await find(req.params.id);
  if (!s) return res.redirect('/saleall');
  const items = await Item.find({}).select('itemName sellingPrice').sort({ itemName: 1 }).lean(), money = s.moneyreceipt[0];
  res.render('saleedit', { s, items, state: stateOf(s), money, total: totalOf(s), modes: MODES, mode: money ? String(money.modeofpayment || 'cash').trim().toLowerCase() : 'cash', modeName });
});

router.post('/saleedit/:id', isLoggedIn, async (req, res) => {
  const stop = (code, error) => { res.locals.skipDaybook = true; return res.status(code).json({ ok: false, error }); };
  const b = req.body || {}, s = await find(req.params.id);
  if (!s) return stop(404, 'This sale is not there any more.');
  if (b.state !== stateOf(s)) return stop(409, 'Somebody changed this sale just now. Please open it again.');

  const date = moment.utc(String(b.date || ''), 'YYYY-MM-DDTHH:mm', true);   // form dates are India clock time saved as UTC
  if (!date.isValid()) return stop(400, 'Please check the date.');
  const items = [];
  for (const x of Array.isArray(b.items) ? b.items.slice(0, 100) : []) {
    const itemName = text(x.name, 90), quantity = num(x.qty), price = num(x.price);
    if (!itemName && isNaN(quantity) && isNaN(price)) continue;
    if (!itemName) return stop(400, 'Please write the item name.');
    if (!(quantity > 0)) return stop(400, 'Please write how many: ' + itemName + '.');
    if (!(price >= 0)) return stop(400, 'Please write the price of ' + itemName + '.');
    items.push({ itemName, quantity, price });
  }
  if (!items.length) return stop(400, 'Please keep one item at least.');
  const extra = [];
  for (const x of Array.isArray(b.charges) ? b.charges.slice(0, 30) : []) {
    const name = text(x.name, 90), cost = num(x.price);
    if (!name && isNaN(cost)) continue;
    if (!name || !Number.isFinite(cost)) return stop(400, 'Please write the name and the amount of the extra charge.');
    extra.push({ id: String(x.id || ''), name, cost });
  }
  const typed = text(b.received, 20), got = typed === '' ? 0 : num(typed);
  if (!(got >= 0)) return stop(400, 'Please check the money received.');
  const money = s.moneyreceipt[0], more = s.moneyreceipt.length > 1, oldMode = money && String(money.modeofpayment || '').trim().toLowerCase();
  const mode = MODES[b.mode] ? b.mode : oldMode || 'cash';

  const was = { lines: s.items.map(i => i.itemName + ' ' + i.quantity + ' @ ' + rs(i.price)).join(', '), total: totalOf(s), date: +s.date, name: s.name, got: money ? money.amount : 0 };
  s.set({ name: text(b.name, 90) || 'Cash', phone: text(b.phone, 40), address: text(b.address, 200), gstNumber: text(b.gst, 20).toUpperCase(), items });
  const moved = moment.utc(was.date).format('YYYY-MM-DDTHH:mm') !== b.date;
  if (moved) s.date = date.toDate();

  // extra charges: changed, added, taken away
  const old = new Map(s.additionalcharges.map(c => [String(c._id), c])), keep = [];
  for (const c of extra) {
    const o = old.get(c.id);
    if (o) { old.delete(c.id); o.additionalchargesName = c.name; o.additionalchargesCost = c.cost; await o.save(); keep.push(o); }
    else keep.push(await Charge.create({ additionalchargesName: c.name, additionalchargesCost: c.cost, salett: s._id }));
  }
  s.additionalcharges = keep;

  // the money
  const comment = commentOf(s.saleNo, s.name);
  let gone = null;
  if (money && !more) {
    if (!got) { gone = money._id; s.moneyreceipt = []; }
    else {
      if (money.amount !== got) money.amount = got;
      if (oldMode !== mode) money.modeofpayment = mode;
      if (moved && +money.Dateandtimeinandout === was.date) money.Dateandtimeinandout = s.date;
      if (money.comment === commentOf(s.saleNo, was.name)) money.comment = comment;
      await money.save();
    }
  } else if (!money && got) {
    s.moneyreceipt = [await Money.create({ inandout: 1, amount: got, Dateandtimeinandout: s.date, modeofpayment: mode, transactionType: 'Business Sale', comment })];
  }
  await s.save();
  if (gone) await Money.deleteOne({ _id: gone });
  if (old.size) await Charge.deleteMany({ _id: { $in: [...old.keys()] } });

  const now = s.items.map(i => i.itemName + ' ' + i.quantity + ' @ ' + rs(i.price)).join(', '), total = totalOf(s);
  res.locals.daybookCtx = [s.saleNo, s.name, now !== was.lines && was.lines + ' → ' + now, total !== was.total && 'total ' + rs(was.total) + ' → ' + rs(total), !more && got !== was.got && 'money ' + rs(was.got) + ' → ' + rs(got), money && !gone && oldMode !== mode && modeName(oldMode) + ' → ' + modeName(mode)].filter(Boolean).join(' · ');
  res.json({ ok: true, id: String(s._id) });
});

// Only the sale: its money stays in Money in/out (the question before says so)
router.post('/deletesale/:id', isLoggedIn, async (req, res) => {
  const s = mongoose.isValidObjectId(req.params.id) && await Sale.findByIdAndDelete(req.params.id).lean();
  if (s) res.locals.daybookCtx = [s.saleNo, s.name, linesOf(s)].filter(Boolean).join(' · '); else res.locals.skipDaybook = true;
  res.redirect('/saleall' + (s ? '?deleted=1' : ''));
});

module.exports = router;
