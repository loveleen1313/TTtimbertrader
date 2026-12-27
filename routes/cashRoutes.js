// ======================================================================
//  Cash with people: how much cash each person at the counter should be holding.
//
//  Every morning at 4 each person starts from 0. For each person, that day:
//                    starting point  (their last hand count of the day, or 0)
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
const crypto = require('crypto');
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const access = require('./access');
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

// Every morning at 4 the cash of each person starts from 0 again (nothing is saved for this: only entries of the day are
// added up). What was left on a day nobody closed is not lost: it is shown as "not closed" for a week.
const DAY = 24 * 3600 * 1000, MORNING = 4;
const morningOf = d => { const m = moment(d).tz(TZ), at = m.clone().startOf('day').add(MORNING, 'hours'); return (m.isBefore(at) ? at.subtract(1, 'day') : at).toDate(); };
const FIRST_DAY = moment.tz('2026-12-23 04:00', TZ).toDate();   // cash with people was started again on this day

// When an entry counts. Evening payments are often typed the next morning with yesterday's date: they belong to
// yesterday's cash (late). Any other date (older, or a receipt of tomorrow) counts when it was typed.
function place(m) {
  const typed = new Date(m.enteredAt), day = +morningOf(typed);
  if (m.Dateandtimeinandout) {
    const own = moment.tz(moment.utc(m.Dateandtimeinandout).format('YYYY-MM-DDTHH:mm:ss'), TZ).toDate();   // form dates are India clock time saved as UTC
    if (+morningOf(own) === day - DAY) return { ...m, at: own, late: true };
  }
  return { ...m, at: typed, late: false };
}
const signed = m => (m.inandout === 1 ? 1 : m.inandout === 0 ? -1 : 0) * (Number(m.amount) || 0);

// Everything that makes up one person's cash since the morning, or since their last count of the day (up to a moment)
async function holdingFor(personId, until) {
  const at = until ? new Date(until) : new Date(), morning = morningOf(at);
  const weekAgo = new Date(Math.max(+morning - 7 * DAY, +FIRST_DAY)), from = new Date(Math.min(+weekAgo, +morning));
  const range = Object.assign({ $gte: from }, until ? { $lte: at } : {});
  const counts = (await CashCount.find({ person: personId }).lean()).filter(c => !until || new Date(c.createdAt) <= at);
  counts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const typed = Object.assign({ $gte: from }, until ? { $lte: new Date(+morning + 2 * DAY) } : {});   // also what was typed the next morning
  const allEntries = (await moneyinandout.find({ by: personId, enteredAt: typed }).populate('receipt', 'receiptChallannumber').lean()).filter(isCash).map(place).filter(m => m.late || !until || m.at <= at);   // now: also an entry a few minutes ahead (another computer's clock)
  const allMoves = await CashMove.find({ $or: [{ from: personId }, { to: personId }], createdAt: range }).lean();
  const round = n => Math.round(n * 100) / 100;

  // One day: from its morning, or from the last count made on it
  const dayOf = (start, end) => {
    const last = counts.find(c => new Date(c.createdAt) >= start && new Date(c.createdAt) < end) || null;
    const inDay = d => { const x = new Date(d); return x < end && (last ? x > new Date(last.createdAt) : x >= start); };
    const lateOnes = allEntries.filter(m => m.late && m.at >= start && m.at < end);
    // Cash counted by hand that day was right already: a late entry then only explains the difference
    const late = last ? round(lateOnes.reduce((s, m) => s + signed(m), 0)) : 0;
    const entries = allEntries.filter(m => (m.late ? !last && lateOnes.includes(m) : inDay(m.at))), moves = allMoves.filter(m => inDay(m.createdAt));
    let cashIn = 0, cashOut = 0, received = 0, given = 0;
    entries.forEach(m => { const a = Number(m.amount) || 0; if (m.inandout === 1) cashIn += a; else if (m.inandout === 0) cashOut += a; });
    moves.forEach(m => { const a = Number(m.amount) || 0; if (S(m.to) === S(personId)) received += a; if (S(m.from) === S(personId)) given += a; });
    const base = last ? Number(last.counted) || 0 : 0;
    return { today: last, late, base, entries, moves, cashIn: round(cashIn), cashOut: round(cashOut), received: round(received), given: round(given), expected: round(base + cashIn - cashOut + received - given) };
  };
  const open = [];   // earlier days with cash left, newest first
  for (let d = +morning - DAY; d >= +weekAgo; d -= DAY) { const left = dayOf(new Date(d), new Date(d + DAY)).expected; if (left !== 0) open.push({ day: moment(d).tz(TZ).format('YYYY-MM-DD'), label: moment(d).tz(TZ).format('D MMM'), left }); }
  const now = dayOf(morning, new Date(+morning + DAY));
  // The whole day, also what happened before a count or the closing
  const end = +morning + DAY, today = d => { const x = +new Date(d); return x >= +morning && x < end; };
  const whole = { entries: allEntries.filter(m => today(m.at)), moves: allMoves.filter(m => today(m.createdAt)), counts: counts.filter(c => today(c.createdAt)) };
  const lastDay = counts[0] ? morningOf(counts[0].createdAt) : null;
  const lastLate = lastDay && +lastDay >= +weekAgo ? dayOf(lastDay, new Date(+lastDay + DAY)).late : 0;
  return { ...now, whole, lastLate, last: counts[0] || null, counts, since: now.today ? new Date(now.today.createdAt) : morning, morning, open };
}

// ?day=2026-12-25 on the cash pages: an earlier day, else today
function dayAsked(value) {
  const today = moment(morningOf(new Date())).tz(TZ).startOf('day'), first = moment(FIRST_DAY).tz(TZ).startOf('day');
  const asked = moment.tz(S(value), 'YYYY-MM-DD', true, TZ), past = asked.isValid() && asked.isBefore(today) && !asked.isBefore(first);
  const shown = past ? asked : today, step = n => shown.clone().add(n, 'day');
  return {
    label: shown.format('ddd D MMM'), past, day: shown.format('YYYY-MM-DD'), max: today.format('YYYY-MM-DD'), min: first.format('YYYY-MM-DD'),
    prev: step(-1).isBefore(first) ? '' : step(-1).format('YYYY-MM-DD'), next: past ? step(1).format('YYYY-MM-DD') : '',
    until: past ? new Date(+shown.clone().add(MORNING, 'hours') + DAY - 1) : undefined,
  };
}
// One person's whole day in one line: opening cash, taken, paid, received, handed over, and how it ended
function daySummary(personId, h) {
  const sum = (l, f) => Math.round(l.filter(f).reduce((s, m) => s + (Number(m.amount) || 0), 0) * 100) / 100, me = S(personId), w = h.whole;
  const closing = w.counts.find(c => c.handed != null) || null;
  return {
    open: sum(w.moves, m => m.kind === 'open' && S(m.to) === me), taken: sum(w.entries, m => m.inandout === 1), paid: sum(w.entries, m => m.inandout === 0),
    received: sum(w.moves, m => m.kind !== 'open' && S(m.to) === me), given: sum(w.moves, m => S(m.from) === me),
    closing: closing && { ...closing, expected: Math.round((closing.expected + h.late) * 100) / 100 }, late: h.late, left: h.expected, any: !!(w.entries.length || w.moves.length || w.counts.length),
  };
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
  open: 'Opening cash saved.',
  close: 'Day closed. Opening cash can be written again tomorrow.',
  changed: 'Not saved: this person\'s cash changed after you opened the page. Please check the new amount and save again.',
  twice: 'Not saved: the same opening cash was saved a moment ago.',
  private: 'Only the owners can do this.',
  clock: 'Not saved: the clock of this computer is wrong. Please correct the time first.',
  handover: 'Handover saved.',
  count: 'Cash count saved.',
  deleted: 'Entry deleted.',
  people: 'List of people saved.',
  bad: 'Please check the amount and the people chosen.',
  notyours: 'Only the person who recorded it can delete it.',
  notlast: 'Only the latest count of a person can be deleted.',
};
const ERRORS = ['bad', 'notyours', 'notlast', 'changed', 'twice', 'clock', 'private'];
const rs = n => (n < 0 ? '−₹' : '₹') + (Math.round(Math.abs(n) * 100) / 100).toLocaleString('en-IN');
const diffWords = d => (d === 0 ? 'matched' : d < 0 ? 'short ' + rs(-d) : 'extra ' + rs(d));
// The other side of a hand-over that is not a person
const isPlace = v => v === 'bank' || v === 'home';
const placeOf = m => (m.place === 'home' ? 'Home' : 'Bank');
const sides = (from, to) => Object.assign(isPlace(from) ? {} : { from }, isPlace(to) ? {} : { to }, from === 'home' || to === 'home' ? { place: 'home' } : {});
// The owners (same people as the cash flow page, routes/access.js) write their own opening cash and bring cash from home.
// Their boxes, counts and home cash are shown only to each other, and are not written to the daybook.
const isOwner = u => access.can({ user: u, isAuthenticated: () => true }, 'moneyChart');
// Cash is counted by time. If the newest count lies in the future, this computer's clock is behind: nothing would add up.
const clockWrong = async () => { const c = await CashCount.findOne({}).sort({ createdAt: -1 }).select('createdAt').lean(); return !!c && new Date(c.createdAt) - Date.now() > 60000; };
// The same press twice (two phones, slow internet) gets the same id, so the database itself refuses the second one
const onceId = (...parts) => new mongoose.Types.ObjectId(crypto.createHash('sha256').update(parts.map(S).join('|')).digest('hex').slice(0, 24));
const again = e => !!e && e.code === 11000;
const inOne = async work => { const s = await mongoose.startSession(); try { await s.withTransaction(() => work(s)); } finally { await s.endSession(); } };

// ---------- Main page ----------
router.get('/cash', isLoggedIn, async (req, res) => {
  try {
    const me = S(req.user._id), days = dayAsked(req.query.day);
    const owner = isOwner(req.user), all = await cashPeople();
    if (owner && !all.some(p => S(p._id) === me)) all.push(await userModel.findById(me).select('username fullname cashHolder').lean());
    const people = all.filter(p => owner || !isOwner(p));
    const cards = [];
    for (const p of people) {
      const h = await holdingFor(p._id);
      const lastOpen = await CashMove.findOne({ to: p._id, kind: 'open' }).sort({ createdAt: -1 }).lean();
      const opened = h.moves.filter(m => m.kind === 'open' && S(m.to) === S(p._id)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null;   // not closed yet
      const old = days.past ? await holdingFor(p._id, days.until) : h;
      cards.push({ day: daySummary(p._id, old), id: S(p._id), name: nameOf(p), ticked: !!p.cashHolder, h, opened, lastOpen: lastOpen ? { amount: lastOpen.amount, from: lastOpen.from ? S(lastOpen.from) : placeOf(lastOpen).toLowerCase() } : null });
    }
    cards.sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name)));

    const allUsers = await userModel.find({}).select('username fullname cashHolder').lean();
    allUsers.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    const names = new Map(allUsers.map(u => [S(u._id), nameOf(u)]));

    const owners = new Set(allUsers.filter(isOwner).map(u => S(u._id)));
    const open = id => owner || !owners.has(S(id));                                                     // may this viewer see this person's cash
    const moveOpen = m => [m.from, m.to].some(id => id && open(id));                                    // owner to owner, home or bank: only owners
    const monthAgo = moment.tz(TZ).subtract(30, 'days').toDate();
    const moves = (await CashMove.find({ createdAt: { $gte: monthAgo } }).lean()).filter(moveOpen);
    const counts = (await CashCount.find({ createdAt: { $gte: monthAgo } }).lean()).filter(c => open(c.person));
    const latestCount = new Map();
    cards.forEach(c => { if (c.h.last) latestCount.set(c.id, S(c.h.last._id)); });
    const closing = new Map(counts.filter(c => c.move).map(c => [S(c.move), c]));      // these hand-overs are shown with their closing
    const movesById = new Map(moves.map(m => [S(m._id), m]));
    const givenTo = c => { const m = movesById.get(S(c.move)); return !m ? '' : m.to ? names.get(S(m.to)) || 'Someone' : placeOf(m); };
    const recent = [
      ...moves.filter(m => !closing.has(S(m._id))).map(m => ({ kind: 'move', open: m.kind === 'open', id: S(m._id), at: m.createdAt, from: m.from ? names.get(S(m.from)) || 'Someone' : placeOf(m), to: m.to ? names.get(S(m.to)) || 'Someone' : placeOf(m), amount: m.amount, note: m.note, by: names.get(S(m.by)) || '', mine: S(m.by) === me })),
      ...counts.map(c => ({ kind: 'count', closed: c.handed != null, handed: c.handed, to: givenTo(c), id: S(c._id), at: c.createdAt, person: names.get(S(c.person)) || 'Someone', counted: c.counted, expected: c.expected, note: c.note, by: names.get(S(c.by)) || '', mine: S(c.by) === me, latest: latestCount.get(S(c.person)) === S(c._id) })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 40);

    res.render('cash', {
      pageKey: new mongoose.Types.ObjectId(),
      cards, days, recent, allUsers, me, owner, nameOf, when,
      total: cards.reduce((s, c) => s + c.h.expected, 0),
      holders: allUsers.filter(u => u.cashHolder || S(u._id) === me || owners.has(S(u._id)) || cards.some(c => c.id === S(u._id))),
      countable: allUsers.filter(u => open(u._id) && (u.cashHolder || S(u._id) === me || cards.some(c => c.id === S(u._id)))),
      message: MESSAGES[req.query.msg] || '',
      isError: ERRORS.includes(req.query.msg),
    });
  } catch (e) {
    console.error('cash page', e);
    res.status(500).send('Could not open the cash page');
  }
});

// ---------- Cash in the top bar (public/javascripts/top-cash.js) ----------
// Asked by every page, so the figures are kept for a minute, and thrown away as soon as anything is saved.
let kept = null, turn = 0;
const changed = (req, res, next) => { if (!['GET', 'HEAD'].includes(req.method)) { kept = null; turn++; res.on('finish', () => { kept = null; turn++; }); } next(); };
async function cashToday() {
  if (kept && Date.now() - kept.at < 60000 && +kept.morning === +morningOf(new Date())) return kept.cards;
  const mine = turn, people = await cashPeople();
  const cards = await Promise.all(people.map(async p => ({ p, h: await holdingFor(p._id) })));
  if (mine === turn) kept = { at: Date.now(), morning: morningOf(new Date()), cards };
  return cards;
}
router.get('/cash/today.json', async (req, res) => {
  if (!req.isAuthenticated()) return res.status(401).json(null);
  try {
    const me = S(req.user._id), owner = isOwner(req.user);
    const state = h => (h.today ? (h.today.handed != null ? 'Day closed ' : 'Counted ') + moment(h.today.createdAt).tz(TZ).format('h:mm a') : h.whole.moves.some(m => m.kind === 'open') ? 'Opening cash written' : 'No opening cash today');
    const people = (await cashToday()).filter(c => owner || !isOwner(c.p))
      .map(c => ({ id: S(c.p._id), name: nameOf(c.p), me: S(c.p._id) === me, amount: c.h.expected, state: state(c.h) }))
      .sort((a, b) => b.me - a.me || a.name.localeCompare(b.name));
    const mine = people.find(p => p.me) || (owner ? { amount: 0 } : null);
    res.set('Cache-Control', 'no-store').json({ mine: mine && { amount: mine.amount }, people: mine ? people : [], total: owner ? Math.round(people.reduce((s, p) => s + p.amount, 0) * 100) / 100 : null });
  } catch (e) {
    console.error('cash today', e.message);
    res.status(500).json(null);
  }
});

// ---------- One person's detail ----------
router.get('/cash/person/:id', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(res, 'bad');
    const person = await userModel.findById(req.params.id).select('username fullname').lean();
    if (!person) return res.redirect('/cash');
    if (isOwner(person) && !isOwner(req.user)) return refuse(res, 'private');
    const days = dayAsked(req.query.day), h = await holdingFor(person._id, days.until);
    const allUsers = await userModel.find({}).select('username fullname').lean();
    const names = new Map(allUsers.map(u => [S(u._id), nameOf(u)]));
    const id = S(person._id);
    const part = days.past ? h.whole : h;   // an earlier day is shown from morning to closing
    const lines = [
      ...(days.past ? h.whole.counts.map(c => ({ at: c.createdAt, what: c.handed != null ? 'Day closed' : 'Counted', set: Number(c.counted) || 0, move: true, amount: 0 })) : []),
      ...part.entries.map(m => ({ at: m.at, what: [m.receipt && m.receipt.receiptChallannumber, m.transactionType, m.comment, m.late && 'typed ' + when(m.enteredAt)].filter(Boolean).join(' · ') || 'Money entry', amount: (m.inandout === 1 ? 1 : -1) * (Number(m.amount) || 0) })),
      ...part.moves.map(m => (S(m.to) === id
        ? { at: m.createdAt, what: (m.kind === 'open' ? 'Opening cash from ' : 'Received from ') + (m.from ? names.get(S(m.from)) || 'someone' : placeOf(m).toLowerCase()) + (m.note ? ' · ' + m.note : ''), amount: Number(m.amount) || 0, move: true }
        : { at: m.createdAt, what: 'Handed to ' + (m.to ? names.get(S(m.to)) || 'someone' : placeOf(m).toLowerCase()) + (m.note ? ' · ' + m.note : ''), amount: -(Number(m.amount) || 0), move: true })),
    ].sort((a, b) => new Date(a.at) - new Date(b.at) || (a.set == null ? 0 : 1) - (b.set == null ? 0 : 1));   // a closing comes after its hand-over
    let run = days.past ? 0 : h.base;
    lines.forEach(l => { run = l.set == null ? Math.round((run + l.amount) * 100) / 100 : l.set; l.balance = run; });
    res.render('cashperson', { person, name: nameOf(person), h, days, lines: lines.reverse(), counts: h.counts.slice(0, 20), names, when });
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
    const okParty = v => isPlace(v) || isId(v);
    if (!okParty(from) || !okParty(to) || from === to || (isPlace(from) && isPlace(to)) || !(amount > 0)) return refuse(res, 'bad');
    if ((from === 'home' || to === 'home') && !isOwner(req.user)) return refuse(res, 'private');
    const ids = [from, to].filter(isId);
    const found = await userModel.find({ _id: { $in: ids } }).select('username').lean();
    if (found.length !== ids.length) return refuse(res, 'bad');
    if ((from === 'home' || to === 'home') && isOwner(found[0])) res.locals.skipDaybook = true;
    if (await clockWrong()) return refuse(res, 'clock');
    await CashMove.create({ ...sides(from, to), amount, note: text(req.body.note, 200), by: req.user._id });
    res.redirect('/cash?msg=handover');
  } catch (e) {
    console.error('cash handover', e);
    refuse(res, 'bad');
  }
});

// ---------- Morning: opening cash for the person at the counter ----------
router.post('/cash/open', isLoggedIn, safe(async (req, res) => {
  const person = S(req.body.person), from = S(req.body.from), amount = amountOf(req.body.amount);
  if (!isId(person) || !(isPlace(from) || isId(from)) || from === person || !(amount > 0)) return refuse(res, 'bad');
  const ids = [person, from].filter(isId), found = await userModel.find({ _id: { $in: ids } }).select('fullname username').lean();
  if (found.length !== ids.length) return refuse(res, 'bad');
  const ofOwner = isOwner(found.find(u => S(u._id) === person));
  if (!isOwner(req.user) && (ofOwner || from === 'home' || person === S(req.user._id))) return refuse(res, 'private');
  if (await clockWrong()) return refuse(res, 'clock');
  const last = await CashCount.findOne({ person }).sort({ createdAt: -1 }).select('createdAt').lean();   // a day already closed does not matter
  const from2 = new Date(Math.max(Date.now() - 2 * 60000, last ? +new Date(last.createdAt) : 0));
  if (await CashMove.findOne({ to: person, kind: 'open', amount, createdAt: { $gt: from2 } }).lean()) return refuse(res, 'twice');
  const move = { ...sides(from, person), amount, kind: 'open', by: req.user._id };
  if (isId(req.body.key)) move._id = onceId('open', req.body.key, person, amount);   // key: new each time the page is opened
  try { await CashMove.create(move); } catch (e) { if (again(e)) return refuse(res, 'twice'); throw e; }
  const who = id => (isPlace(id) ? (id === 'home' ? 'Home' : 'Bank') : nameOf(found.find(u => S(u._id) === id)));
  res.locals.daybookCtx = who(from) + ' → ' + who(person) + ' · ' + rs(amount);
  if (ofOwner) res.locals.skipDaybook = true;
  res.redirect('/cash?msg=open');
}));

// ---------- Evening: everything is given back. The hand-over and the count are saved together, or not at all ----------
router.post('/cash/close', isLoggedIn, safe(async (req, res) => {
  const person = S(req.body.person), to = S(req.body.to), got = amountOf(S(req.body.got).trim() === '' ? 'x' : req.body.got), seen = Number(req.body.seen);
  if (!isId(person) || !(isPlace(to) || isId(to)) || to === person || !(got >= 0)) return refuse(res, 'bad');
  const ids = [person, to].filter(isId), found = await userModel.find({ _id: { $in: ids } }).select('fullname username').lean();
  if (found.length !== ids.length) return refuse(res, 'bad');
  const ofOwner = isOwner(found.find(u => S(u._id) === person));
  if (!isOwner(req.user) && (ofOwner || to === 'home')) return refuse(res, 'private');
  if (await clockWrong()) return refuse(res, 'clock');
  const now = new Date(), h = await holdingFor(person, now);
  if (!(Math.abs(seen - h.expected) < 0.01)) return refuse(res, 'changed');   // a new payment, or already closed from another phone
  const left = Math.round((h.expected - got) * 100) / 100, note = text(req.body.note, 200);
  try { await inOne(async session => {
    let move;
    if (got > 0) [move] = await CashMove.create([{ ...sides(person, to), amount: got, kind: 'close', note, by: req.user._id, createdAt: now }], { session });
    await CashCount.create([{ _id: onceId('close', person, h.last ? h.last._id : 'first'), person, counted: 0, expected: left, handed: got, move: move && move._id, note, by: req.user._id, createdAt: now }], { session });
  }); } catch (e) { if (again(e)) return refuse(res, 'changed'); throw e; }
  const who = id => (isPlace(id) ? (id === 'home' ? 'Home' : 'Bank') : nameOf(found.find(u => S(u._id) === id)));
  res.locals.daybookCtx = who(person) + ' → ' + who(to) + ' · gave ' + rs(got) + ', should be ' + rs(h.expected) + ' · ' + diffWords(-left);
  if (ofOwner) res.locals.skipDaybook = true;
  res.redirect('/cash?msg=close');
}));

// ---------- Count a person's cash ----------
router.post('/cash/count', isLoggedIn, async (req, res) => {
  try {
    const person = S(req.body.person);
    const counted = amountOf(req.body.counted);
    if (!isId(person) || !(counted >= 0)) return refuse(res, 'bad');
    const p = await userModel.findById(person).select('fullname username').lean();
    if (!p) return refuse(res, 'bad');
    if (isOwner(p) && !isOwner(req.user)) return refuse(res, 'private');
    if (await clockWrong()) return refuse(res, 'clock');
    const h = await holdingFor(person);
    if (isOwner(p)) res.locals.skipDaybook = true;
    const diff = Math.round((counted - h.expected) * 100) / 100;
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
  if (await CashCount.findOne({ move: m._id }).select('_id').lean()) return refuse(res, 'bad');   // part of a closing: that is deleted as a whole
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
  await inOne(async session => {   // a closing takes its hand-over with it
    await CashCount.deleteOne({ _id: c._id }, { session });
    if (c.move) await CashMove.deleteOne({ _id: c.move }, { session });
  });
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
module.exports.changed = changed;         // must stand before every router that saves something
module.exports.cashPeople = cashPeople;   // also used by the cash flow page
