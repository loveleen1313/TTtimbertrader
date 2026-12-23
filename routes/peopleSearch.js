// The search box in the top bar: type a name, phone, address or TT number and see that person's
// receipts, the running ones first, then the closed ones. Only reads.
//   GET /people/find?q=…            people that match (one line per phone number)
//   GET /people/past?phone=&client= the advances they gave before, for the new receipt page (low advance warning)
//   GET /people/:clientId           their running and closed receipts, and the advance they gave before
// A new receipt often makes a new client record, so records with the same phone number are one person.
const express = require('express');
const Client = require('./client');
const Clientsite = require('./clientsite');
const ttreceipt = require('./reciept');
const { summarise } = require('./receiptRent');
const { typed } = require('./receiptNumber');
const { keyOf: itemKey } = require('./stockCalc');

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
const phoneForms = p => [p, p + ' ', '0' + p, '+91' + p];   // the ways one number was typed
const keyOf = c => mobile(c.phone) || S(c._id);
const uniq = list => { const seen = new Set(); return list.map(x => S(x).replace(/\s+/g, ' ').trim()).filter(x => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())); };

// Every record of these people (all their sites), as Map key -> records, newest first
async function wholePeople(clients) {
  const phones = [...new Set(clients.map(c => mobile(c.phone)).filter(Boolean))];
  const more = phones.length ? await Client.find({ phone: { $in: phones.flatMap(phoneForms) } }).select(FIELDS).lean() : [];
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
    const hits = new Map();   // a receipt number was typed: person -> that receipt

    const tt = typed(q);
    if (tt) {   // the same number can be in two years: the newest receipt first
      const rs = await ttreceipt.find({ receiptChallannumber: { $in: tt.list } }).sort({ _id: -1 }).limit(20).select('receiptclientname receiptChallannumber').lean();
      const cs = new Map((await Client.find({ _id: { $in: rs.map(r => r.receiptclientname).filter(Boolean) } }).select(FIELDS).lean()).map(c => [S(c._id), c]));
      rs.forEach((r, i) => { const c = cs.get(S(r.receiptclientname)); if (!c) return; add([c]); if (!hits.has(keyOf(c))) hits.set(keyOf(c), { no: r.receiptChallannumber, order: i }); });
    }
    // "98765 43210" or "+91 98765…" is one number; otherwise every word must be somewhere in name, phone or address
    const digits = q.replace(/\D/g, '');
    const words = /^[\d\s+()-]+$/.test(q) && digits.length >= 6 ? [digits.slice(-10)] : q.toLowerCase().split(' ').slice(0, 6);
    if (!(tt && tt.tt)) {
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
      const hit = hits.get(key), rank = hit ? hit.order / 100 : a.phone === first || names.includes(q.toLowerCase()) ? 1 : names.some(n => n.startsWith(first)) || a.phone.startsWith(first) ? 2 : 3;
      return Object.assign(a, { running, closed: mineR.length - running, last, rank, receipt: hit ? hit.no : '' });
    }).sort((a, b) => a.rank - b.rank || (b.running > 0) - (a.running > 0) || b.last - a.last);
    res.json({ q, more: Math.max(0, rows.length - SHOW), people: rows.slice(0, SHOW).map(({ rank, ...p }) => p) });
  } catch (e) { next(e); }
});

const lean = { lean: true };
const ITEMS = [
  { path: 'receiptclientname', select: 'clientName address phone', options: lean },
  { path: 'generalitemreceipt', options: lean, populate: { path: 'onngoing', model: 'returnitem', select: 'quantity returndateAt mtTick', options: lean } },
  { path: 'farmaitemreceipt', options: lean, populate: { path: 'onngoing', model: 'farmain', select: 'noofsetsfarma returndateAt mtTick', options: lean } },
  { path: 'scaffoldingitemreceipt', options: lean, populate: { path: 'returnscaffolding', model: 'scaffoldingin', select: 'Dateandtimescaffoldingreturn quantityscaffolding mtTick', options: lean } }
];
const MONEY = [
  { path: 'moneyreceipt', select: 'inandout amount comment Dateandtimeinandout modeofpayment', options: lean },
  { path: 'additionalcharges', select: 'additionalchargesCost', options: lean }
];
const size = (...a) => { const s = a.filter(Boolean).join(' × '); return s && ' (' + s + ')'; };   // brackets, so the size is not read as the quantity
// "Double Stair 8 Ft × 2": given, or (left) only what has not come back
function itemsOf(r, left) {
  const back = (list, key) => (left ? (list || []).reduce((s, x) => s + num(x && x[key]), 0) : 0);
  const rows = [
    ...(r.generalitemreceipt || []).filter(Boolean).map(g => [S(g.itemoutname).replace(/\s*\(\s*-?\d+(\.\d+)?\s*in\s*stock\s*\)/i, '').trim(), num(g.Quantity) - back(g.onngoing, 'quantity'), rateText(g.rent)]),
    ...(r.farmaitemreceipt || []).filter(Boolean).map(f => ['Farma' + size(f.length1farma, f.length2farma), num(f.noofsetsfarma) - back(f.onngoing, 'noofsetsfarma'), rateText(f.rentpersetfarma), 'Farma']),
    ...(r.scaffoldingitemreceipt || []).filter(Boolean).map(s => ['Scaffolding' + size(s.lengthoutscaffolding, s.heightoutscaffolding), num(s.quantityscaffolding) - back(s.returnscaffolding, 'quantityscaffolding'), rateText(s.rentmultipledayscaffolding, num(s.numberofdayscaffolding)), 'Scaffolding'])
  ];
  return rows.filter(x => x[1] > 0).map(x => ({ name: x[0].trim(), qty: x[1], rate: x[2], kind: x[3] || x[0].trim() }));
}

// What was taken and given back on one receipt. The entry made at closing is "recipt clear …".
function moneyOf(r) {
  const o = { advance: 0, more: 0, back: 0, closedOn: null }; let closing = 0;
  (r.moneyreceipt || []).filter(m => m && !require('./receiptMoney').isPending(m)).forEach(m => {
    const atClosing = /cle?ar/i.test(S(m.comment));
    if (atClosing) closing += m.inandout === 1 ? num(m.amount) : m.inandout === 0 ? -num(m.amount) : 0;   // 1,500 given and 50 got = 1,450 given
    else if (m.inandout === 0) o.back += num(m.amount);
    else if (m.inandout === 1) o.advance += num(m.amount);
    if (atClosing) o.closedOn = m.Dateandtimeinandout;
  });
  if (closing > 0) o.more = closing; else o.back -= closing;
  o.paid = o.advance + o.more - o.back;                                    // what stayed with us
  o.known = o.advance > 0 || (o.more > 0 && !o.back);                      // some old receipts lost their money entries
  return o;
}
const rateText = (n, days) => (num(n) ? '₹' + num(n).toLocaleString('en-IN') + (days ? ' for ' + days + ' days' : ' a day') : '');
const middle = list => { const a = [...list].sort((x, y) => x - y), h = a.length >> 1; return a.length ? (a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2) : 0; };

// The past in short: which advance this person gave, for which material, and if it was enough.
// rows: every receipt, newest first, as { date, no, running, money, items (as given) }
function recordOf(rows) {
  const gave = rows.filter(r => r.money.advance > 0);
  if (!gave.length) return null;
  const one = r => ({ amount: r.money.advance, date: r.date, no: r.no, items: r.items });
  const top = gave.reduce((m, r) => (r.money.advance > m.money.advance ? r : m));
  // Same material = one line (sizes of farma and scaffolding together), with its highest advance
  const groups = new Map();
  gave.filter(r => r.items.length).forEach(r => {
    const byKind = new Map();
    r.items.forEach(x => byKind.set(x.kind, (byKind.get(x.kind) || 0) + x.qty));
    const key = [...byKind.keys()].map(k => k.toLowerCase()).sort().join('+');
    const g = groups.get(key) || { times: 0, best: null };
    g.times++;
    if (!g.best || r.money.advance > g.best.amount) g.best = { amount: r.money.advance, date: r.date, no: r.no, items: [...byKind].map(([name, qty]) => ({ name, qty })) };
    groups.set(key, g);
  });
  const done = rows.filter(r => !r.running && r.money.known && r.money.paid >= 0), short = done.filter(r => r.money.more > 0);
  return {
    top: one(top), last: one(gave[0]),
    usual: middle(gave.slice(0, 10).map(r => r.money.advance)), usualOf: Math.min(10, gave.length),
    materials: [...groups.values()].map(g => Object.assign(g.best, { times: g.times })),
    closed: done.length, short: short.length, shortMost: Math.max(0, ...short.map(r => r.money.more)),
    paid: done.reduce((s, r) => s + r.money.paid, 0), since: done.length ? done[done.length - 1].date : null
  };
}

// The material of a receipt for comparing: general items by their item list name, farma in sets,
// scaffolding by its area (its quantity is nearly always 1, whatever the size).
const area = s => { const a = parseFloat(s.lengthoutscaffolding) * parseFloat(s.heightoutscaffolding); return a > 0 ? a : 0; };
function materialOf(r) {
  const m = new Map(), add = (key, name, qty, text) => { if (!(qty > 0)) return; const o = m.get(key) || { key, qty: 0, texts: [] }; o.qty += qty; o.texts.push(text); o.name = name; m.set(key, o); };
  itemsOf(Object.assign({}, r, { farmaitemreceipt: [], scaffoldingitemreceipt: [] }), false).forEach(x => add(itemKey(x.name), x.name, x.qty, ''));
  (r.farmaitemreceipt || []).filter(Boolean).forEach(f => add('#farma', 'Farma', num(f.noofsetsfarma), ''));
  (r.scaffoldingitemreceipt || []).filter(Boolean).forEach(s => { const n = num(s.quantityscaffolding) || 1; add('#scaffolding', 'Scaffolding', area(s) * n, s.lengthoutscaffolding + ' × ' + s.heightoutscaffolding + (n > 1 ? ' × ' + n : '')); });
  return [...m.values()].map(o => ({ key: o.key, qty: o.qty, text: o.key === '#scaffolding' ? 'Scaffolding ' + o.texts.join(' + ') : o.name + ' × ' + o.qty }));
}

// New receipt page: every advance this person gave, with the material. The page compares the new one with these.
router.get('/people/past', async (req, res, next) => {
  try {
    const p = mobile(req.query.phone);
    const cs = p ? await Client.find({ phone: { $in: phoneForms(p) } }).select(FIELDS).sort({ _id: -1 }).lean()
      : isId(req.query.client) ? await Client.find({ _id: req.query.client }).select(FIELDS).lean() : [];
    if (!cs.length) return res.json({ name: '', record: null, given: [] });
    const recs = p ? cs : (await wholePeople(cs)).get(keyOf(cs[0]));
    const list = await ttreceipt.find({ _id: { $in: receiptIds(recs) } }).sort({ receiptdate: -1, _id: -1 })
      .select('receiptChallannumber receiptdate final generalitemreceipt farmaitemreceipt scaffoldingitemreceipt moneyreceipt')
      .populate([...ITEMS.slice(1).map(({ path, options }) => ({ path, options })), MONEY[0]]).lean();
    const rows = list.map(r => ({ r, date: r.receiptdate, no: S(r.receiptChallannumber), running: r.final !== 1, money: moneyOf(r), items: itemsOf(r, false) }));
    const record = recordOf(rows);
    if (record) delete record.materials;
    res.json({ name: S(recs[0].clientName).trim(), record, given: rows.filter(x => x.money.advance > 0).map(x => ({ id: S(x.r._id), no: x.no, date: x.date, amount: x.money.advance, material: materialOf(x.r) })) });
  } catch (e) { next(e); }
});

router.get('/people/:id', async (req, res, next) => {
  try {
    const c = isId(req.params.id) && await Client.findById(req.params.id).select(FIELDS).lean();
    if (!c) return res.status(404).json({ error: 'This customer was not found.' });
    const recs = (await wholePeople([c])).get(keyOf(c));
    const list = await ttreceipt.find({ _id: { $in: receiptIds(recs) } }).sort({ receiptdate: -1, _id: -1 }).populate([...ITEMS, ...MONEY]).lean();
    const base = r => ({ id: S(r._id), no: S(r.receiptChallannumber), date: r.receiptdate, order: S(r.Attachorderno), name: S((r.receiptclientname || {}).clientName), address: S((r.receiptclientname || {}).address) });
    const rows = list.map(r => ({ r, date: r.receiptdate, no: S(r.receiptChallannumber), running: r.final !== 1, money: moneyOf(r), items: itemsOf(r, false) }));
    const old = rows.filter(x => !x.running);
    res.json(Object.assign(about(recs), {
      allUrl: mobile(c.phone) && c.phone === mobile(c.phone) ? '/lastallaccountphone/' + c.phone : recs.length === 1 ? '/lastallaccount/' + c._id : '',
      record: recordOf(rows),
      running: rows.filter(x => x.running).map(({ r }) => {
        const m = summarise(r);
        return Object.assign(base(r), { items: itemsOf(r, true), advance: m.advance, due: m.due, remaining: m.remaining, dropbox: r.dropbox === 'on' });
      }),
      closed: old.length,
      old: old.slice(0, CLOSED_MAX).map(x => Object.assign(base(x.r), { items: x.items, money: x.money }))
    }));
  } catch (e) { next(e); }
});

module.exports = Object.assign(router, { mobile, keyOf, uniq, wholePeople, receiptIds, itemsOf, ITEMS, MONEY, FIELDS });   // also used by the joint bill
