// The search box in the top bar: type a name, phone, address or TT number and see that person's
// receipts, the running ones first, then the closed ones. Only reads.
//   GET /people/find?q=…            people that match (one line per phone number)
//   GET /people/:clientId           their running receipts, and how many are closed
//   GET /people/:clientId?closed=1  their closed receipts
// A new receipt often makes a new client record, so records with the same phone number are one person.
const express = require('express');
const Client = require('./client');
const Clientsite = require('./clientsite');
const ttreceipt = require('./reciept');
const { summarise } = require('./receiptRent');

const router = express.Router();
const S = v => String(v == null ? '' : v);
const num = v => Number(v) || 0;
const isId = v => /^[a-f\d]{24}$/i.test(S(v));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SHOW = 10, CLOSED_MAX = 200;
const FIELDS = 'clientName phone address receiptinit';

// A real mobile number. "NIL", "0", "" and 9999999999 are shared by strangers, so they never join records.
function mobile(v) {
  const d = S(v).replace(/\D/g, '').slice(-10);
  return /^[6-9]\d{9}$/.test(d) && new Set(d).size > 2 ? d : '';
}
const keyOf = c => mobile(c.phone) || S(c._id);
const uniq = list => { const seen = new Set(); return list.map(x => S(x).replace(/\s+/g, ' ').trim()).filter(x => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())); };

// Every record of these people (all their sites), as Map key -> records, newest first
async function wholePeople(clients) {
  const phones = [...new Set(clients.map(c => mobile(c.phone)).filter(Boolean))];
  const more = phones.length ? await Client.find({ phone: { $in: phones.flatMap(p => [p, p + ' ', '0' + p, '+91' + p]) } }).select(FIELDS).lean() : [];
  const byId = new Map([...clients, ...more].map(c => [S(c._id), c]));
  const people = new Map();
  [...byId.values()].sort((a, b) => (S(a._id) < S(b._id) ? 1 : -1)).forEach(c => { const k = keyOf(c); if (!people.has(k)) people.set(k, []); people.get(k).push(c); });
  return people;
}
const receiptIds = recs => recs.flatMap(c => c.receiptinit || []);
const about = recs => ({ id: S(recs[0]._id), names: uniq(recs.map(c => c.clientName)), phone: mobile(recs[0].phone) || S(recs[0].phone).trim(), addresses: uniq(recs.map(c => c.address)) });

router.get('/people/find', async (req, res, next) => {
  try {
    const q = S(req.query.q).replace(/\s+/g, ' ').trim().slice(0, 60);
    if (q.length < 2) return res.json({ q, people: [] });
    const found = new Map(), add = list => list.forEach(c => found.set(S(c._id), c));
    let hit = null;   // a receipt number was typed: that receipt

    const tt = q.match(/^(tt)?[\s\/-]*(\d{1,6})$/i);
    if (tt && (tt[1] || tt[2].length >= 3)) {
      const r = await ttreceipt.findOne({ receiptChallannumber: 'TT/' + tt[2].padStart(4, '0') }).select('receiptclientname receiptChallannumber').lean();
      const c = r && await Client.findById(r.receiptclientname).select(FIELDS).lean();
      if (c) { add([c]); hit = { client: S(c._id), key: keyOf(c), no: r.receiptChallannumber }; }
    }
    // "98765 43210" or "+91 98765…" is one number; otherwise every word must be somewhere in name, phone or address
    const digits = q.replace(/\D/g, '');
    const words = /^[\d\s+()-]+$/.test(q) && digits.length >= 6 ? [digits.slice(-10)] : q.toLowerCase().split(' ').slice(0, 6);
    if (!(tt && tt[1])) {
      const where = (fields, start) => ({ $and: words.map(w => { const rx = new RegExp((start ? '(^|[^a-z0-9])' : '') + esc(w), 'i'); return { $or: fields.map(f => ({ [f]: rx })) }; }) });
      const mine = ['clientName', 'phone', 'address'];
      add(await Client.find(where(mine, true)).select(FIELDS).sort({ _id: -1 }).limit(300).lean());
      if (found.size < SHOW) {   // also inside words ("shri" + "ram"), and the names and phones of sites
        const [inside, sites] = await Promise.all([
          Client.find(where(mine, false)).select(FIELDS).sort({ _id: -1 }).limit(100).lean(),
          Clientsite.find(where(['clientNamesite', 'phonesite', 'addresssite'], false)).select('client').limit(50).lean()
        ]);
        add(inside);
        if (sites.length) add(await Client.find({ _id: { $in: sites.map(s => s.client).filter(Boolean) } }).select(FIELDS).lean());
      }
    }
    if (!found.size) return res.json({ q, people: [] });

    const people = await wholePeople([...found.values()]);
    const receipts = await ttreceipt.find({ _id: { $in: [...people.values()].flatMap(receiptIds) } }).select('final receiptdate').lean();
    const byId = new Map(receipts.map(r => [S(r._id), r]));
    const first = words[0];
    const rows = [...people].map(([key, recs]) => {
      const mineR = receiptIds(recs).map(i => byId.get(S(i))).filter(Boolean);
      const a = about(recs), running = mineR.filter(r => r.final !== 1).length;
      const last = mineR.reduce((m, r) => Math.max(m, +new Date(r.receiptdate) || 0), 0);
      const names = a.names.map(n => n.toLowerCase());
      const rank = hit && hit.key === key ? 0 : a.phone === first || names.includes(q.toLowerCase()) ? 1 : names.some(n => n.startsWith(first)) || a.phone.startsWith(first) ? 2 : 3;
      return Object.assign(a, { running, closed: mineR.length - running, last, rank, receipt: hit && hit.key === key ? hit.no : '' });
    }).sort((a, b) => a.rank - b.rank || (b.running > 0) - (a.running > 0) || b.last - a.last);
    res.json({ q, more: Math.max(0, rows.length - SHOW), people: rows.slice(0, SHOW).map(({ rank, ...p }) => p) });
  } catch (e) { next(e); }
});

const lean = { lean: true };
const ITEMS = [
  { path: 'receiptclientname', select: 'clientName address phone', options: lean },
  { path: 'generalitemreceipt', options: lean, populate: { path: 'onngoing', model: 'returnitem', select: 'quantity returndateAt mtTick', options: lean } },
  { path: 'farmaitemreceipt', options: lean, populate: { path: 'onngoing', model: 'farmain', select: 'noofsetsfarma returndateAt mtTick', options: lean } },
  { path: 'scaffoldingitemreceipt', options: lean, populate: { path: 'returnscaffolding', model: 'scaffoldingin', select: 'Dateandtimescaffoldingreturn quantityscaffolding', options: lean } }
];
const MONEY = [
  { path: 'moneyreceipt', select: 'inandout amount', options: lean },
  { path: 'additionalcharges', select: 'additionalchargesCost', options: lean }
];
// "Double Stair 8 Ft × 2": given, or (left) only what has not come back
function itemsOf(r, left) {
  const back = (list, key) => (left ? (list || []).reduce((s, x) => s + num(x && x[key]), 0) : 0);
  const rows = [
    ...(r.generalitemreceipt || []).filter(Boolean).map(g => [S(g.itemoutname).replace(/\s*\(\s*-?\d+(\.\d+)?\s*in\s*stock\s*\)/i, ''), num(g.Quantity) - back(g.onngoing, 'quantity')]),
    ...(r.farmaitemreceipt || []).filter(Boolean).map(f => ['Farma ' + [f.length1farma, f.length2farma].filter(Boolean).join(' × '), num(f.noofsetsfarma) - back(f.onngoing, 'noofsetsfarma')]),
    ...(r.scaffoldingitemreceipt || []).filter(Boolean).map(s => ['Scaffolding ' + [s.lengthoutscaffolding, s.heightoutscaffolding].filter(Boolean).join(' × '), num(s.quantityscaffolding) - back(s.returnscaffolding, 'quantityscaffolding')])
  ];
  return rows.filter(x => x[1] > 0).map(x => ({ name: x[0].trim(), qty: x[1] }));
}

router.get('/people/:id', async (req, res, next) => {
  try {
    const c = isId(req.params.id) && await Client.findById(req.params.id).select(FIELDS).lean();
    if (!c) return res.status(404).json({ error: 'This customer was not found.' });
    const recs = (await wholePeople([c])).get(keyOf(c));
    const ids = receiptIds(recs);
    const base = r => ({ id: S(r._id), no: S(r.receiptChallannumber), date: r.receiptdate, order: S(r.Attachorderno), name: S((r.receiptclientname || {}).clientName), address: S((r.receiptclientname || {}).address) });
    if (req.query.closed === '1') {
      const list = await ttreceipt.find({ _id: { $in: ids }, final: 1 }).sort({ receiptdate: -1 }).limit(CLOSED_MAX).populate(ITEMS).lean();
      return res.json({ closed: list.map(r => Object.assign(base(r), { items: itemsOf(r, false) })) });
    }
    const [list, closed] = await Promise.all([
      ttreceipt.find({ _id: { $in: ids }, final: { $ne: 1 } }).sort({ receiptdate: -1 }).populate([...ITEMS, ...MONEY]).lean(),
      ttreceipt.countDocuments({ _id: { $in: ids }, final: 1 })
    ]);
    res.json(Object.assign(about(recs), {
      allUrl: mobile(c.phone) && c.phone === mobile(c.phone) ? '/lastallaccountphone/' + c.phone : recs.length === 1 ? '/lastallaccount/' + c._id : '',
      closed,
      running: list.map(r => {
        const m = summarise(r);
        return Object.assign(base(r), { items: itemsOf(r, true), advance: m.advance, due: m.due, remaining: m.remaining, dropbox: r.dropbox === 'on' });
      })
    }));
  } catch (e) { next(e); }
});

module.exports = router;
