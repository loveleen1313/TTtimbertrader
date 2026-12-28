// Call today (/calls): one line for each customer worth a call today, and why.
//   take      the rent is more than the advance and material is still with them
//   ending    the advance of all their receipts together finishes within 3 days
//   close     all material is back but the receipt is still open
//   after     the "Call after" days written on the receipt are over and nobody called since
//   promise   they were called before and today (or earlier) is the day to call again
// What they say is saved as a phone call on the receipt (the same notes as the phone icon in All receipts).
const express = require('express');
const ttreceipt = require('./reciept');
const phoneModel = require('./phone');
const JointBill = require('./jointBillModel');
const { summarise, together } = require('./receiptRent');
const people = require('./peopleSearch');

const router = express.Router();
const S = v => String(v == null ? '' : v);
const isId = v => /^[a-f\d]{24}$/i.test(S(v));
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);
const DAY = 864e5, IST = 5.5 * 36e5, SOON = 3;
const dayOf = t => new Date(+new Date(t) + IST).toISOString().slice(0, 10);          // real time -> the day in India
const plus = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const isDay = v => /^\d{4}-\d\d-\d\d$/.test(S(v)) && !isNaN(Date.parse(v)) && new Date(Date.parse(v)).toISOString().startsWith(v);

async function callList(now = Date.now()) {
  const today = dayOf(now);
  const [list, links] = await Promise.all([
    ttreceipt.find({ final: { $ne: 1 } }).sort({ receiptdate: 1, _id: 1 }).select('-image').populate([...people.ITEMS, ...people.MONEY]).lean(),
    JointBill.find().select('receipts').lean()
  ]);
  const calls = await phoneModel.find({ receipt: { $in: list.map(r => r._id) } }).sort({ date: 1, _id: 1 }).populate({ path: 'by', select: 'fullname username', options: { lean: true } }).lean();
  const linkOf = new Map(links.flatMap(g => g.receipts.map(r => [S(r), S(g._id)])));

  // One customer = one phone number, or receipts that were linked by hand. Receipts in Dropbox are kept as a list of their own,
  // but linked ones stay together as long as one of them is not in Dropbox.
  const same = new Map(), top = k => { while (same.has(k)) k = same.get(k); return k; }, inUse = new Set(), first = new Map();
  list.forEach(r => {
    const g = linkOf.get(S(r._id)), k = r.receiptclientname && people.keyOf(r.receiptclientname); if (!g || !k) return;
    if (r.dropbox !== 'on') inUse.add(g);
    if (!first.has(g)) first.set(g, k); else if (top(k) !== top(first.get(g))) same.set(top(k), top(first.get(g)));
  });
  const persons = new Map(), callsOf = new Map(), keyByReceipt = new Map();
  list.forEach(r => {
    const c = r.receiptclientname; if (!c) return;
    const who = top(people.keyOf(c)), box = r.dropbox === 'on' && !inUse.has(linkOf.get(S(r._id))), key = who + (box ? '#box' : '');
    keyByReceipt.set(S(r._id), who);
    if (!persons.has(key)) persons.set(key, { who, box, receipts: [] });
    persons.get(key).receipts.push(r);
  });
  calls.forEach(c => { const k = keyByReceipt.get(S(c.receipt)); if (k) callsOf.set(k, c); });   // the newest call stays

  const rows = [];
  persons.forEach(p => {
    const rs = p.receipts.map(r => {
      const m = summarise(r), left = people.itemsOf(r, true);
      return { r, m, id: S(r._id), no: S(r.receiptChallannumber), date: r.receiptdate, left, given: people.itemsOf(r, false).length > 0 };
    });
    const due = Math.round(rs.reduce((s, x) => s + x.m.due, 0)), advance = Math.round(rs.reduce((s, x) => s + x.m.advance, 0)), take = due - advance;
    const call = callsOf.get(p.who) || null, calledOn = call ? dayOf(call.date) : '', why = [];
    const next = call && isDay(call.nextCall) ? call.nextCall : '';

    if (next && next <= today) why.push({ kind: 'promise', day: next });
    const out = rs.filter(x => x.left.length), back = rs.filter(x => !x.left.length && x.given);
    if (take > 0 && out.length) why.push({ kind: 'take' });
    if (back.length) why.push({ kind: 'close', nos: back.map(x => x.no) });
    if (take <= 0) {
      const all = together(rs.map(x => x.m));
      if (out.length && all.runway != null && all.runway <= SOON) why.push({ kind: 'ending', nos: out.map(x => x.no), day: plus(today, all.runway) });
    }
    rs.forEach(x => {
      const n = Number(x.r.callafter);
      if (!(n > 0) || !x.date || !x.left.length) return;
      const on = plus(new Date(x.date).toISOString().slice(0, 10), n);
      if (on <= today && calledOn < on) why.push({ kind: 'after', nos: [x.no], day: on, days: n });
    });
    if (!why.length) return;

    const c = [...p.receipts].reverse()[0].receiptclientname;
    const waiting = next ? next > today : calledOn === today;      // called: comes back on the day that was chosen
    const joint = rs.length > 1 && rs.every(x => linkOf.get(x.id) && linkOf.get(x.id) === linkOf.get(rs[0].id)) ? linkOf.get(rs[0].id) : '';
    rows.push({
      id: rs.reduce((a, b) => (b.m.remaining < a.m.remaining ? b : a)).id,       // the call is noted on the receipt that owes most
      name: S(c.clientName).trim(), phone: people.mobile(c.phone), phoneText: S(c.phone).trim(), address: S(c.address).trim(),
      box: p.box, due, advance, take, why, waiting, next, joint,
      receipts: rs.map(x => ({ id: x.id, no: x.no, date: x.date, take: Math.round(x.m.due - x.m.advance), items: x.left.map(i => i.name + ' × ' + i.qty).join(', ') })),
      last: call ? { text: S(call.phonetalk), day: calledOn, by: call.by ? S(call.by.fullname || call.by.username) : '' } : null
    });
  });
  // promises first (oldest first), then the most money
  const promise = r => (r.why[0].kind === 'promise' ? r.why[0].day : '9');
  rows.sort((a, b) => promise(a).localeCompare(promise(b)) || b.take - a.take);
  return { today, rows };
}

const TABS = [
  ['today', 'To call', r => !r.waiting && (!r.box || r.why[0].kind === 'promise')],
  ['promise', 'Said they will', r => !r.waiting && r.why[0].kind === 'promise'],
  ['take', 'Money to take', r => !r.waiting && !r.box && r.why.some(w => w.kind === 'take')],
  ['ending', 'Advance finishing', r => !r.waiting && !r.box && r.why.some(w => w.kind === 'ending')],
  ['close', 'All material back', r => !r.waiting && !r.box && r.why.some(w => w.kind === 'close')],
  ['after', 'Call after', r => !r.waiting && !r.box && r.why.some(w => w.kind === 'after')],
  ['later', 'Called, waiting', r => r.waiting],
  ['dropbox', 'Dropbox', r => !r.waiting && r.box]
];

router.get('/calls', wrap(async (req, res) => {
  const { today, rows } = await callList();
  const tab = TABS.find(t => t[0] === req.query.show) || TABS[0];
  const shown = rows.filter(tab[2]);
  res.render('calls', {
    today, rows: shown, tab: tab[0], sum: shown.reduce((s, r) => s + Math.max(0, r.take), 0),
    tabs: TABS.map(t => ({ id: t[0], name: t[1], count: rows.filter(t[2]).length })).filter(t => t.count || t.id === 'today' || t.id === tab[0])
  });
}));

router.post('/calls', wrap(async (req, res) => {
  const text = S(req.body.text).replace(/\s+/g, ' ').trim().slice(0, 300), next = S(req.body.next), today = dayOf(Date.now());
  const no = m => { res.locals.skipDaybook = true; res.status(400).json({ error: m }); };
  if (!isId(req.body.receipt)) return no('Receipt not found.');
  if (!text) return no('Please write what they said.');
  if (!isDay(next) || next <= today || next > plus(today, 366)) return no('Please choose a day after today.');
  const r = await ttreceipt.findOne({ _id: req.body.receipt, final: { $ne: 1 } }).select('receiptChallannumber receiptclientname').populate({ path: 'receiptclientname', select: 'clientName' }).lean();
  if (!r) return no('This receipt was closed or deleted. Please refresh the page.');
  const c = await phoneModel.create({ phonetalk: text, date: new Date(), nextCall: next, receipt: r._id, by: req.user._id });
  await ttreceipt.updateOne({ _id: r._id }, { $push: { phone: c._id } });
  res.locals.daybookCtx = S(r.receiptChallannumber) + ' ' + S((r.receiptclientname || {}).clientName) + ' · "' + text.slice(0, 120) + '" · call again ' + next.split('-').reverse().join('/');
  res.json({ ok: true, id: S(c._id) });
}));

router.callList = callList;
module.exports = router;
