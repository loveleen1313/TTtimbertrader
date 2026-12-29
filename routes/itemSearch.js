// The search box in the top bar also finds items: how many are with customers now and with whom,
// what went out, came back, was sold and bought. Only reads. Worked out from every receipt (itemCalc.js).
//   GET /itemsearch?q=…     items whose name fits
//   GET /itemsearch/:key    everything about one item (key: stockCalc.keyOf)
// Rent earned is sent only to the people who may see the item summary (access.js).
const express = require('express');
const Item = require('./product');
const Sale = require('./Sale');
const Buy = require('./buyitem');
const IC = require('./itemCalc');
const stockNow = require('./stockNow');
const { keyOf, rawKey, aliasMap, allHeights } = require('./stockCalc');
const { can } = require('./access');

const router = express.Router();
const S = v => String(v == null ? '' : v);
const num = v => Number(v) || 0;
const SHOW = 8, ROWS = 60, MONTHS = 12;
const PACKS = [{ key: 'FARMASETS', name: 'Farma (sets)', words: ['farma', 'farma set', 'shuttering'] }, { key: 'SCAFFOLDINGSETS', name: 'Scaffolding (sets)', words: ['scaffolding', 'scaffolding set'] }];

// ---------- which items there are ----------
let book = null;          // { at, list: [{ key, name, as, words, keys, listed, used, messy }] }
async function names() {
  if (book && Date.now() - book.at < 60000) return book.list;
  const [items, sold, bought] = await Promise.all([Item.find({}).select('itemName').lean(), Sale.distinct('items.itemName'), Buy.distinct('items.itemName')]);
  const by = new Map(), D = IC.peek();
  const add = (name, key) => { const k = key || keyOf(name); if (!k || !S(name).trim()) return; if (!by.has(k)) by.set(k, { key: k, name: S(name).trim().replace(/^[^a-z0-9]+([a-z0-9])/i, (m, c) => c.toUpperCase()), as: new Set(), keys: new Set([k]) }); const o = by.get(k); o.as.add(S(name)); o.keys.add(rawKey(name)); };
  items.forEach(i => add(i.itemName));                       // the item list first: its spelling is shown
  const listed = new Set(by.keys()), used = new Map();
  if (D) { D.moves.forEach(m => used.set(m.key, (used.get(m.key) || 0) + 1)); used.forEach((n, k) => add(D.nameOf(k), k)); }
  [...sold, ...bought].forEach(n => add(n));
  PACKS.forEach(p => { p.words.concat(p.name).forEach(w => add(w, p.key)); by.get(p.key).name = p.name; listed.add(p.key); });
  aliasMap().forEach((k, other) => { if (by.has(k)) by.get(k).keys.add(other); });
  const list = [...by.values()].map(o => ({ key: o.key, name: o.name, as: [...o.as], keys: [...o.keys], listed: listed.has(o.key), used: used.get(o.key) || 0,
    messy: /[+:]|in stock/i.test(o.name) || o.name.length > 34,        // several things written in one line
    words: [...new Set([...o.as].join(' ').toLowerCase().split(/[^a-z0-9.]+|(?<=\d)(?=[a-z])|(?<=[a-z])(?=\d)/).filter(Boolean))] }));
  book = { at: Date.now(), list };
  return list;
}

// One letter wrong, missing or extra ("wooden" for "woodern"); two in a long word
function near(a, b) {
  const most = a.length > 7 ? 2 : 1;
  if (a.length < 4 || Math.abs(a.length - b.length) > most) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length] <= most;
}
// 0 = this very item, 1 = every word is a whole word of its name, 2 = the words start so, 3 = nearly; null = no
function fits(o, q, words) {
  const k = rawKey(q);
  if (o.keys.includes(k)) return 0;
  if (words.every(w => o.words.includes(w))) return 1;
  if (words.every(w => o.words.some(x => x.startsWith(w))) || (k.length > 3 && o.keys.some(x => x.startsWith(k)))) return 2;
  return words.every(w => o.words.some(x => x === w || (w.length > 2 && x.startsWith(w)) || near(w, x))) ? 3 : null;
}

router.get('/itemsearch', async (req, res, next) => {
  try {
    const q = S(req.query.q).replace(/\s+/g, ' ').trim().slice(0, 60), words = q.toLowerCase().split(/[^a-z0-9.]+|(?<=\d)(?=[a-z])|(?<=[a-z])(?=\d)/).filter(Boolean).slice(0, 6);
    if (q.length < 2 || !/[a-z]{2}/i.test(q) || !words.length || /^tt\W*\d/i.test(q)) return res.json({ q, items: [], more: 0 });
    const D = IC.peek(), now = new Map();
    if (D) D.recs.forEach(r => { if (r.open && !r.parked) r.pending.forEach((n, k) => now.set(k, (now.get(k) || 0) + n)); });
    let hits = (await names()).map(o => ({ o, key: o.key, name: o.name, rank: fits(o, q, words), out: now.get(o.key) || 0 })).filter(o => o.rank !== null);
    const best = Math.min(...hits.map(o => o.rank));
    if (best < 3) hits = hits.filter(o => o.rank < 3);        // nearly the same only when nothing really fits
    hits.sort((a, b) => a.o.messy - b.o.messy || a.rank - b.rank || b.o.listed - a.o.listed || b.out - a.out || b.o.used - a.o.used || a.name.localeCompare(b.name));
    res.json({ q, sure: best <= 1, more: Math.max(0, hits.length - SHOW), items: hits.slice(0, SHOW).map(({ key, name, out }) => ({ key, name, out: /SETS$/.test(key) ? null : out })) });
  } catch (e) { next(e); }
});

// aggregate, not find: find would first change the spellings to the usual capitals and miss old ones
const linesFrom = (model, spellings) => model.aggregate([{ $match: { 'items.itemName': { $in: spellings } } }, { $project: { name: 1, supplier: 1, date: 1, items: 1 } }]);
// Lines of sales or purchases with this item, newest first
const linesOf = (docs, key, who) => docs.flatMap(d => (d.items || []).filter(i => keyOf(i.itemName) === key).map(i => ({ id: S(d._id), date: d.date, name: S(who(d)).trim(), qty: num(i.quantity), price: num(i.price) }))).filter(x => x.qty).sort((a, b) => new Date(b.date) - new Date(a.date));
const totals = l => ({ qty: l.reduce((s, x) => s + x.qty, 0), amount: Math.round(l.reduce((s, x) => s + x.qty * x.price, 0)), times: l.length, rows: l.slice(0, ROWS) });

router.get('/itemsearch/:key', async (req, res, next) => {
  try {
    const key = S(req.params.key).toUpperCase(), pack = PACKS.find(p => p.key === key), o = (await names()).find(x => x.key === key);
    if (!o) return res.status(404).json({ error: 'This item was not found.' });
    const [D, sales, buys, list, stock] = await Promise.all([IC.load(180000), linesFrom(Sale, o.as), linesFrom(Buy, o.as), Item.find({}).select('itemName rentPrice sellingPrice unit').lean(), pack ? null : stockNow.quick()]);
    const mine = list.filter(i => keyOf(i.itemName) === key), first = f => (mine.find(i => num(i[f]) > 0) || {})[f] || 0;
    const moves = (pack ? D.packs : D.moves).filter(m => m.key === key).sort((a, b) => b.day - a.day);
    const sum = (l, f) => l.reduce((s, x) => s + x[f], 0), out = sum(moves, 'out'), back = sum(moves, 'back');

    // still with customers: one line per receipt. Receipts in Dropbox are not counted, only their pieces are told
    const left = new Map(); let parked = 0;
    if (pack) moves.forEach(m => { if (m.rec.parked) parked += m.out - m.back; else if (m.rec.open) left.set(m.rec, (left.get(m.rec) || 0) + m.out - m.back); });
    else D.recs.forEach(r => { const n = r.open && r.pending.get(key); if (!(n > 0)) return; if (r.parked) parked += n; else left.set(r, n); });
    const since = new Map(); moves.forEach(m => { if (m.out && !(since.get(m.rec) <= m.day)) since.set(m.rec, m.day); });
    const holders = [...left].filter(x => x[1] > 0).map(([r, qty]) => { const s = since.has(r) ? since.get(r) : r.day; return { id: r.id, no: r.no, name: r.client, phone: r.phone, qty, date: IC.dayStr(s), days: D.today - s + 1, quiet: r.stale }; }).sort((a, b) => a.quiet - b.quiet || b.qty - a.qty);
    const now = sum(holders, 'qty');

    const sold = linesOf(sales, key, d => d.name), bought = linesOf(buys, key, d => d.supplier);
    const months = [], t = new Date(D.today * 864e5);
    for (let i = 0; i < MONTHS; i++) months.push({ m: new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1)).toISOString().slice(0, 7), out: 0, back: 0, sold: 0, bought: 0 });
    const at = new Map(months.map(x => [x.m, x])), put = (m, f, n) => { const x = at.get(m); if (x) x[f] += n; };
    moves.forEach(m => { const x = IC.dayStr(m.day).slice(0, 7); put(x, 'out', m.out); put(x, 'back', m.back); });
    [[sold, 'sold'], [bought, 'bought']].forEach(([l, f]) => l.forEach(x => { if (x.date) put(new Date(x.date).toISOString().slice(0, 7), f, x.qty); }));
    while (months.length > 1 && !['out', 'back', 'sold', 'bought'].some(f => months[months.length - 1][f])) months.pop();

    // in the shop: only when somebody counted this item (Stock page)
    // A farma plate is counted by height; here all heights are together, so its number shows when every height is counted
    const st = stock ? [...stock.rows.values()].filter(r => r.key === key || (r.listed && allHeights(r.key) === key)) : [], all = st.length > 0 && st.every(r => r.count);
    const shop = all ? st.reduce((n, r) => n + r.shop, 0) : null, counted = all ? st.map(r => r.count.createdAt).sort((a, b) => a - b)[0] : null;

    const about = {
      key, name: o.name, pack: !!pack, unit: S((mine[0] || {}).unit), rent: first('rentPrice'), price: first('sellingPrice'), listed: mine.length > 0 || !!pack, at: D.builtAt,
      now, parked: Math.max(0, parked), holders: holders.slice(0, 200), holdersAll: holders.length, out, back, first: moves.length ? IC.dayStr(moves[moves.length - 1].day) : '',
      shop, counted, months,
      moves: moves.slice(0, ROWS).map(m => ({ date: IC.dayStr(m.day), out: m.out, back: m.back, closing: !!m.byClosing, id: m.rec.id, no: m.rec.no, name: m.rec.client })),
      sold: totals(sold), bought: totals(bought)
    };
    if (can(req, 'itemSummary')) {
      const a = IC.dayStr(D.today).slice(0, 8) + '01', got = (from, to) => Math.round((IC.rentBetween(D, from, to).get(key) || { rent: 0 }).rent);
      about.earned = { all: got(-1e6, D.today), month: got(IC.strDay(a), D.today) };
    }
    res.json(about);
  } catch (e) { next(e); }
});

module.exports = router;
