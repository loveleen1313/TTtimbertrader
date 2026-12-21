// ======================================================================
//  Cash with people: how much cash each person at the counter should be holding.
//
//  For each person:  starting point  (their last hand count, or 0)
//                  + cash they took in      (money entries they made, mode "cash", in)
//                  − cash they paid out     (money entries they made, mode "cash", out)
//                  + cash handed to them    (CashMove to them)
//                  − cash they handed over  (CashMove from them, incl. to the bank)
//  Money entries record who made them automatically (see moneyinandout.js), so this
//  starts counting from the day this page went live. UPI / Paytm goes to the bank and
//  is not counted as cash with a person.
//  Mounted from routes/index.js (after the daybook recorder). Every page needs a login.
// ======================================================================
const express = require('express');
const moment = require('moment-timezone');
const userModel = require('./users');
const moneyinandout = require('./moneyinandout');
const { CashMove, CashCount } = require('./cashModels');

const router = express.Router();
const TZ = 'Asia/Kolkata';
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
const isId = v => /^[a-f\d]{24}$/i.test(String(v || ''));
const S = v => String(v == null ? '' : v);
const amountOf = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[,₹\s]/g, '')) * 100) / 100; return Number.isFinite(n) ? n : NaN; };
const text = (v, max) => String(v || '').trim().slice(0, max);
const nameOf = u => (u ? (String(u.fullname || '').trim() || u.username || 'Someone') : 'Bank');
const isCash = m => String(m.modeofpayment || '').trim().toLowerCase() === 'cash';
const when = d => (d ? moment(d).tz(TZ).format('D MMM, h:mm a') : '');

// Everything that makes up one person's cash since their last count
async function holdingFor(personId) {
  const counts = await CashCount.find({ person: personId }).lean();
  counts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const last = counts[0] || null;
  const since = last ? new Date(last.createdAt) : null;
  const after = since ? { $gt: since } : { $exists: true };

  const entries = (await moneyinandout.find({ by: personId, enteredAt: after }).populate('receipt', 'receiptChallannumber').lean()).filter(isCash);
  const moves = await CashMove.find({ $or: [{ from: personId }, { to: personId }], createdAt: since ? { $gt: since } : { $exists: true } }).lean();

  let cashIn = 0, cashOut = 0, received = 0, given = 0;
  entries.forEach(m => { const a = Number(m.amount) || 0; if (m.inandout === 1) cashIn += a; else if (m.inandout === 0) cashOut += a; });
  moves.forEach(m => { const a = Number(m.amount) || 0; if (S(m.to) === S(personId)) received += a; if (S(m.from) === S(personId)) given += a; });
  const base = last ? Number(last.counted) || 0 : 0;
  const round = n => Math.round(n * 100) / 100;
  return { last, counts, since, base, entries, moves, cashIn: round(cashIn), cashOut: round(cashOut), received: round(received), given: round(given), expected: round(base + cashIn - cashOut + received - given) };
}

// People shown on the page: those ticked as handling cash, plus anyone with cash activity
async function cashPeople() {
  const ids = new Set();
  (await userModel.find({ cashHolder: true }).select('_id').lean()).forEach(u => ids.add(S(u._id)));
  (await moneyinandout.distinct('by', { by: { $ne: null } })).forEach(id => id && ids.add(S(id)));
  (await CashMove.find({}).select('from to').lean()).forEach(m => { if (m.from) ids.add(S(m.from)); if (m.to) ids.add(S(m.to)); });
  (await CashCount.distinct('person')).forEach(id => id && ids.add(S(id)));
  if (!ids.size) return [];
  return userModel.find({ _id: { $in: [...ids] } }).select('username fullname cashHolder').lean();
}

// Send back with a message; refused requests are not written to the daybook
const refuse = (res, msg, to) => { res.locals.skipDaybook = true; res.redirect((to || '/cash') + '?msg=' + msg); };

// Async route errors go back to the page instead of hanging the request
const safe = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(e => { console.error('cash', req.path, e); if (!res.headersSent) refuse(res, 'bad'); });

const MESSAGES = {
  handover: 'Handover saved.',
  count: 'Cash count saved.',
  deleted: 'Entry deleted.',
  people: 'List of people saved.',
  bad: 'Please check the amount and the people chosen.',
  notyours: 'Only the person who recorded it can delete it.',
  notlast: 'Only the latest count of a person can be deleted.',
};

// ---------- Main page ----------
router.get('/cash', isLoggedIn, async (req, res) => {
  try {
    const me = S(req.user._id);
    const people = await cashPeople();
    const cards = [];
    for (const p of people) {
      const h = await holdingFor(p._id);
      cards.push({ id: S(p._id), name: nameOf(p), ticked: !!p.cashHolder, h });
    }
    cards.sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name)));

    const allUsers = await userModel.find({}).select('username fullname cashHolder').lean();
    allUsers.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    const names = new Map(allUsers.map(u => [S(u._id), nameOf(u)]));

    const monthAgo = moment.tz(TZ).subtract(30, 'days').toDate();
    const moves = await CashMove.find({ createdAt: { $gte: monthAgo } }).lean();
    const counts = await CashCount.find({ createdAt: { $gte: monthAgo } }).lean();
    const latestCount = new Map();
    cards.forEach(c => { if (c.h.last) latestCount.set(c.id, S(c.h.last._id)); });
    const recent = [
      ...moves.map(m => ({ kind: 'move', id: S(m._id), at: m.createdAt, from: m.from ? names.get(S(m.from)) || 'Someone' : 'Bank', to: m.to ? names.get(S(m.to)) || 'Someone' : 'Bank', amount: m.amount, note: m.note, by: names.get(S(m.by)) || '', mine: S(m.by) === me })),
      ...counts.map(c => ({ kind: 'count', id: S(c._id), at: c.createdAt, person: names.get(S(c.person)) || 'Someone', counted: c.counted, expected: c.expected, note: c.note, by: names.get(S(c.by)) || '', mine: S(c.by) === me, latest: latestCount.get(S(c.person)) === S(c._id) })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 40);

    res.render('cash', {
      cards, recent, allUsers, me, nameOf, when,
      total: cards.reduce((s, c) => s + c.h.expected, 0),
      holders: allUsers.filter(u => u.cashHolder || S(u._id) === me || cards.some(c => c.id === S(u._id))),
      message: MESSAGES[req.query.msg] || '',
      isError: ['bad', 'notyours', 'notlast'].includes(req.query.msg),
    });
  } catch (e) {
    console.error('cash page', e);
    res.status(500).send('Could not open the cash page');
  }
});

// ---------- One person's detail ----------
router.get('/cash/person/:id', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(res, 'bad');
    const person = await userModel.findById(req.params.id).select('username fullname').lean();
    if (!person) return res.redirect('/cash');
    const h = await holdingFor(person._id);
    const allUsers = await userModel.find({}).select('username fullname').lean();
    const names = new Map(allUsers.map(u => [S(u._id), nameOf(u)]));
    const id = S(person._id);
    const lines = [
      ...h.entries.map(m => ({ at: m.enteredAt, what: [m.receipt && m.receipt.receiptChallannumber, m.transactionType, m.comment].filter(Boolean).join(' · ') || 'Money entry', amount: (m.inandout === 1 ? 1 : -1) * (Number(m.amount) || 0) })),
      ...h.moves.map(m => (S(m.to) === id
        ? { at: m.createdAt, what: 'Received from ' + (m.from ? names.get(S(m.from)) || 'someone' : 'bank') + (m.note ? ' · ' + m.note : ''), amount: Number(m.amount) || 0, move: true }
        : { at: m.createdAt, what: 'Handed to ' + (m.to ? names.get(S(m.to)) || 'someone' : 'bank') + (m.note ? ' · ' + m.note : ''), amount: -(Number(m.amount) || 0), move: true })),
    ].sort((a, b) => new Date(a.at) - new Date(b.at));
    let run = h.base;
    lines.forEach(l => { run = Math.round((run + l.amount) * 100) / 100; l.balance = run; });
    res.render('cashperson', { person, name: nameOf(person), h, lines: lines.reverse(), counts: h.counts.slice(0, 20), names, when });
  } catch (e) {
    console.error('cash person', e);
    res.status(500).send('Could not open this page');
  }
});

// ---------- Hand over cash (person → person, person → bank, bank → person) ----------
router.post('/cash/handover', isLoggedIn, async (req, res) => {
  try {
    const from = S(req.body.from), to = S(req.body.to);
    const amount = amountOf(req.body.amount);
    const okParty = v => v === 'bank' || isId(v);
    if (!okParty(from) || !okParty(to) || from === to || (from === 'bank' && to === 'bank') || !(amount > 0)) return refuse(res, 'bad');
    const ids = [from, to].filter(isId);
    if ((await userModel.find({ _id: { $in: ids } }).select('_id').lean()).length !== ids.length) return refuse(res, 'bad');
    await CashMove.create({ from: from === 'bank' ? undefined : from, to: to === 'bank' ? undefined : to, amount, note: text(req.body.note, 200), by: req.user._id });
    res.redirect('/cash?msg=handover');
  } catch (e) {
    console.error('cash handover', e);
    refuse(res, 'bad');
  }
});

// ---------- Count a person's cash ----------
router.post('/cash/count', isLoggedIn, async (req, res) => {
  try {
    const person = S(req.body.person);
    const counted = amountOf(req.body.counted);
    if (!isId(person) || !(counted >= 0)) return refuse(res, 'bad');
    if (!(await userModel.findById(person).select('_id').lean())) return refuse(res, 'bad');
    const h = await holdingFor(person);
    const p = await userModel.findById(person).select('fullname username').lean();
    const diff = Math.round((counted - h.expected) * 100) / 100;
    const rs = n => '₹' + Math.round(n).toLocaleString('en-IN');
    res.locals.daybookCtx = nameOf(p) + ' · counted ' + rs(counted) + ', expected ' + rs(h.expected) + (diff === 0 ? ' · matched' : diff < 0 ? ' · short ' + rs(-diff) : ' · extra ' + rs(diff));
    await CashCount.create({ person, counted, expected: h.expected, note: text(req.body.note, 200), by: req.user._id });
    res.redirect(req.body.back === 'person' ? '/cash/person/' + person : '/cash?msg=count');
  } catch (e) {
    console.error('cash count', e);
    refuse(res, 'bad');
  }
});

// ---------- Delete (only by the person who recorded it) ----------
router.post('/cash/move/:id/delete', isLoggedIn, safe(async (req, res) => {
  if (!isId(req.params.id)) return refuse(res, 'bad');
  const m = await CashMove.findById(req.params.id).lean();
  if (!m) return refuse(res, 'bad');
  if (S(m.by) !== S(req.user._id)) return refuse(res, 'notyours');
  await CashMove.deleteOne({ _id: m._id });
  res.redirect('/cash?msg=deleted');
}));

router.post('/cash/count/:id/delete', isLoggedIn, safe(async (req, res) => {
  if (!isId(req.params.id)) return refuse(res, 'bad');
  const c = await CashCount.findById(req.params.id).lean();
  if (!c) return refuse(res, 'bad');
  if (S(c.by) !== S(req.user._id)) return refuse(res, 'notyours');
  const later = (await CashCount.find({ person: c.person }).lean()).some(x => new Date(x.createdAt) > new Date(c.createdAt));
  if (later) return refuse(res, 'notlast');
  await CashCount.deleteOne({ _id: c._id });
  res.redirect('/cash?msg=deleted');
}));

// ---------- Who handles cash ----------
router.post('/cash/people', isLoggedIn, safe(async (req, res) => {
  const picked = [].concat(req.body.holders || []).map(S).filter(isId);
  await userModel.updateMany({ _id: { $in: picked } }, { $set: { cashHolder: true } });
  await userModel.updateMany({ _id: { $nin: picked }, cashHolder: true }, { $set: { cashHolder: false } });
  res.redirect('/cash?msg=people');
}));

module.exports = router;
module.exports.holdingFor = holdingFor;
module.exports.cashPeople = cashPeople;   // also used by the cash flow page
