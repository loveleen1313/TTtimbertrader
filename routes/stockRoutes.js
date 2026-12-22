// ======================================================================
//  Godown stock: what is in each godown and what is out on rent from it.
//  Mounted from routes/index.js (after the daybook recorder). Every page needs a login.
//  See stockCalc.js for how the numbers are worked out.
// ======================================================================
const express = require('express');
const moment = require('moment-timezone');
const Item = require('./product');
const ttreceipt = require('./reciept');
const userModel = require('./users');
const { Godown, StockMove, KINDS } = require('./stockModels');
const Calc = require('./stockCalc');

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
  notyours: 'Only the person who entered it can delete it.',
};

async function godownList(all) {
  const g = await Godown.find(all ? {} : { active: true }).lean();
  return g.sort((a, b) => (a.order - b.order) || (new Date(a.createdAt) - new Date(b.createdAt)));
}

// Open receipts with everything needed to know what is still out.
// Mongoose populate on 300+ receipts was very slow (6–160 s), so the lines and their returns
// are fetched directly: one query per collection, run side by side, only the fields needed.
const generalout = require('./generalout');
const farmaout = require('./farmaout');
const scaffoldingout = require('./scaffoldingout');
const returnitem = require('./returnitem');
const farmain = require('./farmain');
const scaffoldingin = require('./scaffoldingin');
const Client = require('./client');
const PLATE_FIELDS = Calc.PLATES.map(n => 'plate' + n + 'inchfarma').join(' ');
const PART_FIELDS = Calc.SCAFF_PARTS.map(p => p[0]).join(' ');

async function openReceipts(extra) {
  const rs = await ttreceipt.find(Object.assign({ final: { $ne: 1 } }, extra || {}))
    .select('godown final receiptChallannumber receiptdate receiptclientname generalitemreceipt farmaitemreceipt scaffoldingitemreceipt').lean();
  const idsOf = (list, k) => list.flatMap(d => d[k] || []);
  const byId = list => new Map(list.map(d => [S(d._id), d]));
  const [gl, fl, sl, cl] = await Promise.all([
    generalout.find({ _id: { $in: idsOf(rs, 'generalitemreceipt') } }).select('itemoutname Quantity onngoing').lean(),
    farmaout.find({ _id: { $in: idsOf(rs, 'farmaitemreceipt') } }).select(PLATE_FIELDS + ' noofsetsfarma onngoing').lean(),
    scaffoldingout.find({ _id: { $in: idsOf(rs, 'scaffoldingitemreceipt') } }).select(PART_FIELDS + ' returnscaffolding').lean(),
    Client.find({ _id: { $in: rs.map(r => r.receiptclientname).filter(Boolean) } }).select('clientName').lean(),
  ]);
  const [gr, fr, sr] = await Promise.all([
    returnitem.find({ _id: { $in: idsOf(gl, 'onngoing') } }).select('quantity').lean(),
    farmain.find({ _id: { $in: idsOf(fl, 'onngoing') } }).select(PLATE_FIELDS + ' noofsetsfarma').lean(),
    scaffoldingin.find({ _id: { $in: idsOf(sl, 'returnscaffolding') } }).select(PART_FIELDS + ' currentLedger6ft5in').lean(),
  ]);
  const G = byId(gl), F = byId(fl), SC = byId(sl), C = byId(cl), GR = byId(gr), FR = byId(fr), SR = byId(sr);
  const pick = (ids, M) => (ids || []).map(id => M.get(S(id))).filter(Boolean);
  gl.forEach(l => { l.onngoing = pick(l.onngoing, GR); });
  fl.forEach(l => { l.onngoing = pick(l.onngoing, FR); });
  sl.forEach(l => { l.returnscaffolding = pick(l.returnscaffolding, SR); });
  rs.forEach(r => {
    r.generalitemreceipt = pick(r.generalitemreceipt, G);
    r.farmaitemreceipt = pick(r.farmaitemreceipt, F);
    r.scaffoldingitemreceipt = pick(r.scaffoldingitemreceipt, SC);
    r.receiptclientname = C.get(S(r.receiptclientname)) || null;
  });
  return rs;
}

async function loadGrid() {
  const [godowns, items, moves, receipts] = await Promise.all([godownList(), Item.find({}).select('itemName alertQuantity unit').lean(), StockMove.find({}).lean(), openReceipts()]);
  moves.forEach(m => { m.key = Calc.canon(m.key); });   // entries saved under another name of the item count for the item
  return { godowns, items, moves, receipts, ...Calc.grid({ godowns, items, moves, receipts }) };
}

// ---------- Stock page ----------
router.get('/stock', isLoggedIn, safe(async (req, res) => {
  const G = await loadGrid();
  const users = await userModel.find({}).select('username fullname').lean();
  const names = new Map(users.map(u => [S(u._id), S(u.fullname).trim() || u.username]));
  const allGodowns = await godownList(true);
  const gName = new Map(allGodowns.map(g => [S(g._id), g.name]));
  const monthAgo = moment.tz(TZ).subtract(30, 'days').toDate();
  const recent = G.moves.filter(m => new Date(m.createdAt) >= monthAgo).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 40);
  const usedIds = new Set([...G.receipts.map(r => S(r.godown)), ...(await ttreceipt.distinct('godown', { godown: { $ne: null } })).map(S), ...G.moves.flatMap(m => [S(m.godown), S(m.toGodown)])]);
  res.render('stock', {
    ...G, allGodowns, usedIds, recent, names, gName, KINDS, when, me: S(req.user._id),
    noGodownReceipts: G.receipts.filter(r => !r.godown && Calc.receiptLines(r).some(l => l.pending)).length,
    itemNames: [...new Set(G.rows.map(r => r.name))],
    message: MESSAGES[req.query.msg] || '',
    isError: ['bad', 'notyours', 'exists', 'inuse'].includes(req.query.msg),
  });
}));

// ---------- One item: where it is ----------
router.get('/stock/item/:key', isLoggedIn, safe(async (req, res) => {
  const key = Calc.keyOf(req.params.key);
  const G = await loadGrid();
  const row = G.rows.find(r => r.key === key) || G.unlisted.find(u => u.key === key);
  if (!row) return res.redirect('/stock');
  const users = await userModel.find({}).select('username fullname').lean();
  const names = new Map(users.map(u => [S(u._id), S(u.fullname).trim() || u.username]));
  const gName = new Map(G.godowns.map(g => [S(g._id), g.name]));
  const holders = (G.where.get(key) || []).slice().sort((a, b) => b.qty - a.qty);
  const moves = G.moves.filter(m => m.key === key).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.render('stockitem', { row, holders, moves, godowns: G.godowns, gName, names, KINDS, when, me: S(req.user._id) });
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

// ---------- Stock entry ----------
router.post('/stock/move', isLoggedIn, safe(async (req, res) => {
  const kind = S(req.body.kind);
  const back = req.body.back ? '/stock/item/' + encodeURIComponent(Calc.keyOf(req.body.back)) : '/stock';   // back to the item page when entered there
  const name = text(req.body.name, 80);
  const key = Calc.keyOf(name);
  let qty = Number(req.body.qty);
  const godown = S(req.body.godown), toGodown = S(req.body.toGodown);
  if (!KINDS[kind] || !key || !Number.isFinite(qty) || qty === 0 || !isId(godown)) return refuse(res, back, 'bad');
  if (kind !== 'adjust' && qty < 0) return refuse(res, back, 'bad');
  if (kind === 'transfer' && (!isId(toGodown) || toGodown === godown)) return refuse(res, back, 'bad');
  const ids = kind === 'transfer' ? [godown, toGodown] : [godown];
  if ((await Godown.find({ _id: { $in: ids } }).select('_id').lean()).length !== ids.length) return refuse(res, back, 'bad');
  // Use the item list's spelling when the item is in it
  const listed = (await Item.find({}).select('itemName').lean()).find(i => Calc.keyOf(i.itemName) === key);
  qty = Math.round(qty * 1000) / 1000;
  await StockMove.create({ key, name: listed ? S(listed.itemName).trim() : name, kind, godown, toGodown: kind === 'transfer' ? toGodown : undefined, qty, note: text(req.body.note, 200), by: req.user._id });
  const g = await Godown.find({ _id: { $in: ids } }).select('name').lean();
  const gn = id => (g.find(x => S(x._id) === id) || {}).name || '';
  res.locals.daybookCtx = KINDS[kind].label + ' · ' + (listed ? listed.itemName : name) + ' · ' + qty + ' · ' + gn(godown) + (kind === 'transfer' ? ' → ' + gn(toGodown) : '') + (req.body.note ? ' · "' + text(req.body.note, 200) + '"' : '');
  res.redirect(back + '?msg=move');
}));

router.post('/stock/move/:id/delete', isLoggedIn, safe(async (req, res) => {
  if (!isId(req.params.id)) return refuse(res, '/stock', 'bad');
  const m = await StockMove.findById(req.params.id).lean();
  if (!m) return refuse(res, '/stock', 'bad');
  if (S(m.by) !== S(req.user._id)) return refuse(res, '/stock', 'notyours');
  await StockMove.deleteOne({ _id: m._id });
  res.locals.daybookCtx = KINDS[m.kind].label + ' · ' + m.name + ' · ' + m.qty;
  res.redirect('/stock?msg=deleted');
}));

// ---------- Receipts without a godown ----------
router.get('/stock/assign', isLoggedIn, safe(async (req, res) => {
  const godowns = await godownList();
  const receipts = (await openReceipts({ godown: null })).map(r => ({ r, lines: Calc.receiptLines(r).filter(l => l.pending) }))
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
