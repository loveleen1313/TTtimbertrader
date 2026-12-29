// What is in the shop now, one number per item for all godowns together:
//
//   ours now  = the last count (pieces seen in the shop + pieces with customers at that moment)
//               + bought, came in, found   − sold, went out, broken or lost      (everything entered after the count)
//   in shop   = ours now − out on receipts now
//
// Receipts in Dropbox are not "with customers" (their material is often back already, or lost): what is still open on them
// is kept apart (parked) and shown in no total. It stays in the sum of the shop, so a receipt that is moved into Dropbox,
// or a return entered on it later, never makes the shop number wrong.
//
// Sales, purchases and items charged on a receipt are read from their own bills each time, so an edited
// or deleted bill corrects the stock by itself. An item nobody has counted yet has no stock number.
const mongoose = require('mongoose');
const Item = require('./product');
const Sale = require('./Sale');
const Buy = require('./buyitem');
const Charge = require('./additionalcharges');
const ttreceipt = require('./reciept');
const generalout = require('./generalout');
const farmaout = require('./farmaout');
const scaffoldingout = require('./scaffoldingout');
const returnitem = require('./returnitem');
const farmain = require('./farmain');
const scaffoldingin = require('./scaffoldingin');
const Client = require('./client');
const { StockMove } = require('./stockModels');
const Calc = require('./stockCalc');
const { keyOf, canon } = Calc;

const S = v => String(v == null ? '' : v);
const num = v => Number(v) || 0;
const round = n => Math.round(n * 1000) / 1000;
const madeAt = d => +new Date(d.createdAt || d.addedAt || new mongoose.Types.ObjectId(S(d._id)).getTimestamp());

// Open receipts with everything needed to know what is still out.
// Mongoose populate on 300+ receipts was very slow (6–160 s), so the lines and their returns
// are fetched directly: one query per collection, run side by side, only the fields needed.
const PLATE_FIELDS = Calc.PLATES.map(n => 'plate' + n + 'inchfarma').join(' ');
const PART_FIELDS = Calc.SCAFF_PARTS.map(p => p[0]).join(' ');
async function openReceipts(extra) {
  const rs = await ttreceipt.find(Object.assign({ final: { $ne: 1 } }, extra || {}))
    .select('godown final dropbox receiptChallannumber receiptdate receiptclientname generalitemreceipt farmaitemreceipt scaffoldingitemreceipt').lean();
  const idsOf = (list, k) => list.flatMap(d => d[k] || []);
  const byId = list => new Map(list.map(d => [S(d._id), d]));
  const [gl, fl, sl, cl] = await Promise.all([
    generalout.find({ _id: { $in: idsOf(rs, 'generalitemreceipt') } }).select('itemoutname Quantity onngoing').lean(),
    farmaout.find({ _id: { $in: idsOf(rs, 'farmaitemreceipt') } }).select(PLATE_FIELDS + ' heightfarma noofsetsfarma onngoing').lean(),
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

// The sums only, without the database (so they can be checked on their own)
//   moves: StockMove, oldest or newest first   sales / buys: { createdAt, items }   charges: { addedAt, additionalchargesName, qty }
function work({ items, moves, sales, buys, charges, receipts }) {
  const rows = new Map(), chargeName = n => S(n).replace(/\s*[x×=-]\s*\d+(\.\d+)?$/i, '');
  const row = (key, name) => { if (!rows.has(key)) rows.set(key, { key, name: S(name).trim() || key, unit: '', alert: 0, listed: false, rent: 0, parked: 0, count: null, since: { bought: 0, sold: 0, lost: 0, found: 0 }, owned: null, shop: null, entries: [] }); return rows.get(key); };
  (items || []).forEach(i => { const k = keyOf(Calc.stockName(i)); if (!k) return; const r = row(k, Calc.stockName(i)); r.listed = true; r.unit = r.unit || S(i.unit); r.alert = Math.max(r.alert, num(i.alertQuantity)); });
  const isParked = r => r && r.dropbox === 'on', out = Calc.onRent((receipts || []).filter(r => !isParked(r))), parked = Calc.onRent((receipts || []).filter(isParked));
  [[out, 'rent'], [parked, 'parked']].forEach(([o, f]) => o.rent.forEach(m => m.forEach((q, k) => { row(k, o.names.get(k))[f] += q; })));
  const list = (moves || []).map(m => ({ ...m, key: canon(m.key) })).sort((a, b) => madeAt(a) - madeAt(b));
  list.forEach(m => { const r = row(m.key, m.name); r.entries.push(m); if (m.kind === 'count') r.count = m; });
  const after = (key, at) => { const r = rows.get(key); return r && r.count && at > madeAt(r.count) ? r : null; };
  list.forEach(m => {
    const r = m.kind !== 'count' && after(m.key, madeAt(m)); if (!r) return; const q = num(m.qty);
    if (m.kind === 'damage') r.since.lost += q; else if (m.kind === 'sold') r.since.sold += q;
    else if (m.kind === 'adjust') r.since[q < 0 ? 'lost' : 'found'] += Math.abs(q); else if (m.kind !== 'transfer') r.since.bought += q;
  });
  const lines = (docs, f) => (docs || []).forEach(d => (d.items || []).forEach(i => { const r = after(keyOf(i.itemName), madeAt(d)); if (r) r.since[f] += num(i.quantity); }));
  lines(sales, 'sold'); lines(buys, 'bought');
  (charges || []).forEach(c => { const r = num(c.qty) > 0 && after(keyOf(chargeName(c.additionalchargesName)), madeAt(c)); if (r) r.since.sold += num(c.qty); });
  rows.forEach(r => {
    r.rent = round(r.rent); r.parked = round(r.parked);
    // a count keeps everything that was out then, Dropbox too (qty), so the same is taken away now
    if (r.count) { const s = r.since; r.shop = round(num(r.count.qty) + s.bought + s.found - s.sold - s.lost - r.rent - r.parked); r.owned = round(r.shop + r.rent); }
    r.low = r.shop !== null && r.alert > 0 && r.shop <= r.alert;
    r.entries.reverse();
  });
  return { rows, where: out.where };
}

async function load() {
  const [items, moves, receipts] = await Promise.all([Item.find({}).select('itemName itemCategory alertQuantity unit').lean(), StockMove.find({}).lean(), openReceipts()]);
  const first = Math.min(...moves.filter(m => m.kind === 'count').map(madeAt)), since = new Date(first);
  const [sales, buys, charges] = Number.isFinite(first) ? await Promise.all([
    Sale.find({ createdAt: { $gt: since } }).select('items createdAt').lean(), Buy.find({ createdAt: { $gt: since } }).select('items createdAt').lean(),
    Charge.find({ addedAt: { $gt: since }, qty: { $gt: 0 } }).select('additionalchargesName qty addedAt').lean()]) : [[], [], []];
  return { ...work({ items, moves, sales, buys, charges, receipts }), moves, receipts, at: Date.now() };
}

// For the item suggestions ("300 in stock"): asked on every letter, so it answers from memory and renews itself
let kept = null, coming = null;
const renew = () => coming || (coming = load().then(d => { kept = d; return d; }).finally(() => { coming = null; }));
const forget = () => { kept = null; };
async function quick() {
  if (!kept) return renew();
  if (Date.now() - kept.at > 30000) renew().catch(e => console.error('stock', e.message));
  return kept;
}
// Items of the list as the pages get them: a counted item shows what is really in the shop
async function show(items) {
  try {
    if (!(await StockMove.exists({ kind: 'count' }))) return items;
    const { rows } = await quick();
    return items.map(i => { const r = rows.get(keyOf(Calc.stockName(i))); if (!r || r.shop === null) return i; const o = i.toObject ? i.toObject() : { ...i }; o.workingQuantity = o.totalQuantity = Math.max(0, r.shop); return o; });
  } catch (e) { console.error('stock for the item list', e.message); return items; }
}

module.exports = { load, work, show, quick, forget, openReceipts };
