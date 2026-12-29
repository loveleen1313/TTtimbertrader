// ======================================================================
//  Stock: how many of each item are in the shop, with customers, and ours in all.
//  Mounted from routes/index.js (after the daybook recorder). Every page needs a login.
//  See stockNow.js for how the numbers are worked out.
// ======================================================================
const express = require('express');
const moment = require('moment-timezone');
const ttreceipt = require('./reciept');
const userModel = require('./users');
const { Godown, StockMove, KINDS } = require('./stockModels');
const Calc = require('./stockCalc');
const stockNow = require('./stockNow');
const IC = require('./itemCalc');

const router = express.Router();
const TZ = 'Asia/Kolkata';
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
const isId = v => /^[a-f\d]{24}$/i.test(String(v || ''));
const S = v => String(v == null ? '' : v);
const text = (v, max) => String(v || '').trim().slice(0, max);
const when = d => (d ? moment(d).tz(TZ).format('D MMM, h:mm a') : '');
const refuse = (res, to, msg) => { res.locals.skipDaybook = true; res.redirect(to + (to.includes('?') ? '&' : '?') + 'msg=' + msg); };
const safe = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(e => { console.error('stock', req.path, e); if (!res.headersSent) refuse(res, '/stock', 'bad'); });

const MESSAGES = {
  godowns: 'Godowns saved.',
  exists: 'A godown with that name already exists.',
  gdeleted: 'Godown deleted.',
  inuse: 'This godown is used by receipts or stock entries, so it can only be hidden, not deleted.',
  move: 'Stock entry saved.',
  deleted: 'Stock entry deleted.',
  assigned: 'Godowns set on the receipts.',
  bad: 'Please check what you entered.',
  notcounted: 'Count this item first, then broken or found pieces can be entered.',
  notyours: 'Only the person who entered it can delete it.',
};

async function godownList(all) {
  const g = await Godown.find(all ? {} : { active: true }).lean();
  return g.sort((a, b) => (a.order - b.order) || (new Date(a.createdAt) - new Date(b.createdAt)));
}

// ---------- Stock page ----------
const people = async () => new Map((await userModel.find({}).select('username fullname').lean()).map(u => [S(u._id), S(u.fullname).trim() || u.username]));
// How often an item went out in the last 90 days, and its pieces on receipts where nothing happened for long
async function habits() {
  const D = await IC.load(600000), used = new Map(), quiet = new Map(), add = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
  D.moves.forEach(m => { if (m.out && m.day > D.today - 90) add(used, m.key, 1); });
  D.recs.forEach(r => { if (r.open && r.stale && !r.parked) r.pending.forEach((n, k) => add(quiet, k, n)); });
  return { used, quiet };
}

router.get('/stock', isLoggedIn, safe(async (req, res) => {
  const [G, names, allGodowns] = await Promise.all([stockNow.load(), people(), godownList(true)]);
  const rows = [...G.rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  const monthAgo = moment.tz(TZ).subtract(30, 'days').toDate();
  const usedIds = new Set([...(await ttreceipt.distinct('godown', { godown: { $ne: null } })).map(S), ...G.moves.flatMap(m => [S(m.godown), S(m.toGodown)])]);
  res.render('stock', {
    rows, allGodowns, usedIds, names, KINDS, when, me: S(req.user._id), openCount: G.receipts.filter(r => r.dropbox !== 'on').length,
    recent: G.moves.filter(m => new Date(m.createdAt) >= monthAgo).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 40),
    noGodownReceipts: G.receipts.filter(r => !r.godown && Calc.receiptLines(r).some(l => l.pending)).length,
    message: MESSAGES[req.query.msg] || '',
    isError: ['bad', 'notyours', 'exists', 'inuse', 'notcounted'].includes(req.query.msg),
  });
}));

// ---------- Counting, made for the phone: only what is seen in the shop is entered ----------
router.get('/stock/count', isLoggedIn, safe(async (req, res) => {
  const [G, H, names] = await Promise.all([stockNow.load(), habits(), people()]);
  const items = [...G.rows.values()].filter(r => r.listed || r.count || r.rent)
    .map(r => ({ key: r.key, name: r.name, rent: r.rent, quiet: H.quiet.get(r.key) || 0, used: H.used.get(Calc.allHeights(r.key)) || 0, at: r.count ? +new Date(r.count.createdAt) : 0, last: r.count ? r.count.shop : null, by: r.count ? names.get(S(r.count.by)) || '' : '' }))
    .sort((a, b) => b.used - a.used || b.rent - a.rent || a.name.localeCompare(b.name));
  res.render('stockcount', { items, TOP: 20 });
}));

router.post('/stock/count', isLoggedIn, async (req, res) => {
  try {
    const key = Calc.keyOf(text(req.body.name, 80)), raw = S(req.body.shop).trim(), shop = Math.round(Number(raw) * 1000) / 1000;
    if (!key || raw === '' || !Number.isFinite(shop) || shop < 0 || shop > 1000000) return res.status(400).json({ error: 'Please write how many you see in the shop.' });
    const r = (await stockNow.load()).rows.get(key);   // read again now: something may have gone out since the page was opened
    if (!r) return res.status(404).json({ error: 'This item was not found.' });
    const qty = Math.round((shop + r.rent + r.parked) * 1000) / 1000, total = Math.round((shop + r.rent) * 1000) / 1000, diff = r.shop === null ? null : Math.round((shop - r.shop) * 1000) / 1000;
    const m = await StockMove.create({ key, name: r.name, kind: 'count', qty, shop, rent: r.rent, parked: r.parked, expected: r.shop === null ? undefined : r.shop, by: req.user._id });
    stockNow.forget();
    res.locals.daybookCtx = r.name + ' · ' + shop + ' in the shop + ' + r.rent + ' with customers = ' + total + (diff ? ' · ' + Math.abs(diff) + (diff < 0 ? ' fewer' : ' more') + ' than expected' : '');
    res.json({ shop, rent: r.rent, total, diff, at: +new Date(m.createdAt) });
  } catch (e) { console.error('stock count', e); res.status(500).json({ error: 'Not saved. Please try again.' }); }
});

// ---------- One item: where it is ----------
router.get('/stock/item/:key', isLoggedIn, safe(async (req, res) => {
  const [G, names, godowns] = await Promise.all([stockNow.load(), people(), godownList(true)]);
  const row = G.rows.get(Calc.keyOf(req.params.key));
  if (!row) return res.redirect('/stock');
  res.render('stockitem', {
    row, names, KINDS, when, me: S(req.user._id), gName: new Map(godowns.map(g => [S(g._id), g.name])),
    holders: (G.where.get(row.key) || []).slice().sort((a, b) => b.qty - a.qty),
    message: MESSAGES[req.query.msg] || '', isError: ['bad', 'notyours', 'notcounted'].includes(req.query.msg),
  });
}));

// ---------- Godowns: add / rename / hide ----------
router.post('/godowns', isLoggedIn, safe(async (req, res) => {
  const names = [].concat(req.body.name || []).map(n => text(n, 60));
  const places = [].concat(req.body.place || []).map(p => text(p, 120));
  // A name that already exists is skipped (also stops a double-clicked Save making copies)
  const existing = await Godown.find({}).select('name').lean();
  const seen = new Set(existing.map(g => g.name.trim().toLowerCase()));
  const fresh = [];
  names.forEach((name, i) => {
    const k = name.toLowerCase();
    if (!name || seen.has(k)) return;
    seen.add(k);
    fresh.push({ name, place: places[i] || '', order: existing.length + fresh.length });
  });
  if (!fresh.length) return refuse(res, '/stock', names.some(Boolean) ? 'exists' : 'bad');
  await Godown.insertMany(fresh);
  res.locals.daybookCtx = fresh.map(g => g.name).join(', ');
  res.redirect('/stock?msg=godowns');
}));

router.post('/godowns/:id', isLoggedIn, safe(async (req, res) => {
  if (!isId(req.params.id)) return refuse(res, '/stock', 'bad');
  const name = text(req.body.name, 60);
  if (!name) return refuse(res, '/stock', 'bad');
  const clash = (await Godown.find({}).select('name').lean()).some(g => S(g._id) !== req.params.id && g.name.trim().toLowerCase() === name.toLowerCase());
  if (clash) return refuse(res, '/stock', 'exists');
  await Godown.updateOne({ _id: req.params.id }, { $set: { name, place: text(req.body.place, 120), active: req.body.active !== '0' } });
  res.redirect('/stock?msg=godowns');
}));

// Delete a godown that nothing uses yet (no receipt, no stock entry) - e.g. one added by mistake
router.post('/godowns/:id/delete', isLoggedIn, safe(async (req, res) => {
  if (!isId(req.params.id)) return refuse(res, '/stock', 'bad');
  const g = await Godown.findById(req.params.id).lean();
  if (!g) return refuse(res, '/stock', 'bad');
  const used = (await ttreceipt.countDocuments({ godown: g._id })) + (await StockMove.countDocuments({ $or: [{ godown: g._id }, { toGodown: g._id }] }));
  if (used) return refuse(res, '/stock', 'inuse');
  await Godown.deleteOne({ _id: g._id });
  res.locals.daybookCtx = g.name;
  res.redirect('/stock?msg=gdeleted');
}));

// ---------- What no bill tells: broken or lost, found, came in or went out without a bill ----------
router.post('/stock/move', isLoggedIn, safe(async (req, res) => {
  const kind = S(req.body.kind), key = Calc.keyOf(text(req.body.name, 80)), qty = Math.round(Number(req.body.qty) * 1000) / 1000;
  const back = '/stock/item/' + encodeURIComponent(key);
  if (!key) return refuse(res, '/stock', 'bad');
  if (!KINDS[kind] || !KINDS[kind].form || !Number.isFinite(qty) || qty <= 0) return refuse(res, back, 'bad');
  const r = (await stockNow.load()).rows.get(key);
  if (!r || !r.count) return refuse(res, back, 'notcounted');
  await StockMove.create({ key, name: r.name, kind, qty, note: text(req.body.note, 200), by: req.user._id });
  stockNow.forget();
  res.locals.daybookCtx = KINDS[kind].label + ' · ' + r.name + ' · ' + qty + (req.body.note ? ' · "' + text(req.body.note, 200) + '"' : '');
  res.redirect(back + '?msg=move');
}));

router.post('/stock/move/:id/delete', isLoggedIn, safe(async (req, res) => {
  if (!isId(req.params.id)) return refuse(res, '/stock', 'bad');
  const m = await StockMove.findById(req.params.id).lean();
  if (!m) return refuse(res, '/stock', 'bad');
  if (S(m.by) !== S(req.user._id)) return refuse(res, '/stock', 'notyours');
  await StockMove.deleteOne({ _id: m._id });
  stockNow.forget();
  res.locals.daybookCtx = KINDS[m.kind].label + ' · ' + m.name + ' · ' + (m.kind === 'count' ? m.shop : m.qty);
  res.redirect('/stock/item/' + encodeURIComponent(Calc.canon(m.key)) + '?msg=deleted');
}));

// ---------- Receipts without a godown ----------
router.get('/stock/assign', isLoggedIn, safe(async (req, res) => {
  const godowns = await godownList();
  const receipts = (await stockNow.openReceipts({ godown: null })).map(r => ({ r, lines: Calc.receiptLines(r).filter(l => l.pending) }))
    .filter(x => x.lines.length)
    .sort((a, b) => new Date(b.r.receiptdate || 0) - new Date(a.r.receiptdate || 0));
  res.render('stockassign', { godowns, receipts, when: d => (d ? moment(d).utc().format('D MMM YYYY') : '') });
}));

router.post('/stock/assign', isLoggedIn, safe(async (req, res) => {
  const gIds = new Set((await godownList()).map(g => S(g._id)));
  let n = 0;
  for (const [k, v] of Object.entries(req.body)) {
    const id = k.startsWith('g_') ? k.slice(2) : '';
    if (!isId(id) || !gIds.has(S(v))) continue;
    await ttreceipt.updateOne({ _id: id }, { $set: { godown: v } });
    n++;
  }
  if (!n) return refuse(res, '/stock/assign', 'bad');
  res.locals.daybookCtx = n + ' receipt' + (n === 1 ? '' : 's');
  res.redirect('/stock?msg=assigned');
}));

// Set or change one receipt's godown (from the return page)
router.post('/receipt/:id/godown', isLoggedIn, safe(async (req, res) => {
  if (!isId(req.params.id)) return refuse(res, '/stock', 'bad');
  const g = S(req.body.godown);
  if (g && !(isId(g) && await Godown.findById(g).select('_id').lean())) return refuse(res, '/return/' + req.params.id, 'bad');
  await ttreceipt.updateOne({ _id: req.params.id }, g ? { $set: { godown: g } } : { $unset: { godown: 1 } });
  res.redirect('/return/' + req.params.id + '?godown=saved');
}));

module.exports = router;
