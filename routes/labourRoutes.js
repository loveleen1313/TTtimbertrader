// ======================================================================
//  Labour: workers, daily attendance, work done, salary and payments.
//  Mounted from routes/index.js (after the daybook recorder). Every page needs a login.
// ======================================================================
const express = require('express');
const moment = require('moment-timezone');
const Labour = require('./Labour');
const LabourDay = require('./LabourDay');
const moneyinandout = require('./moneyinandout');
const Pay = require('./labourPay');

const router = express.Router();
const TZ = 'Asia/Kolkata';
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
const isId = v => /^[a-f\d]{24}$/i.test(String(v || ''));
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && moment.tz(v, 'YYYY-MM-DD', true, TZ).isValid();
const isMonth = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || ''));
const today = () => moment.tz(TZ).format('YYYY-MM-DD');
const ymd = d => (d ? moment(d).tz(TZ).format('YYYY-MM-DD') : '');
// Cash-book times are India clock time stored as if it were UTC (4:15 pm is saved as 16:15Z),
// so they are read back as UTC. A real time would show 5½ hours early in Money in/out.
const moneyDay = d => (d ? moment.utc(d).format('YYYY-MM-DD') : '');
const moneyNow = () => new Date(moment.tz(TZ).format('YYYY-MM-DDTHH:mm:ss') + 'Z');
const wantsJson = req => (req.get('accept') || '').includes('application/json');
const money = v => { const n = Math.round(Number(String(v || '').replace(/[,₹\s]/g, '')) * 100) / 100; return Number.isFinite(n) && n >= 0 ? n : 0; };
const text = (v, max) => String(v || '').trim().slice(0, max);
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// What labourPay needs to know about a worker
const terms = w => ({ payType: w.payType || 'monthly', salary: w.salary, dailyWage: w.dailyWage, overtimeRate: w.overtimeRate, joined: ymd(w.joinedOn || w.createdAt), left: w.active === false ? ymd(w.leftOn) : '' });

// Payments: money entries linked by `labour`, plus any old ones only linked through `advances`
async function paymentsFor(workers) {
  const ids = workers.map(w => w._id);
  const linked = workers.flatMap(w => w.advances || []);
  const rows = await moneyinandout.find({ $or: [{ labour: { $in: ids } }, { _id: { $in: linked } }] }).lean();
  const owner = new Map();
  workers.forEach(w => (w.advances || []).forEach(a => owner.set(String(a), String(w._id))));
  return rows
    .filter(m => m.inandout !== 2 && m.inandout !== 3)          // old ₹0 holiday / half-day entries
    .map(m => ({
      id: String(m._id),
      labour: String(m.labour || owner.get(String(m._id)) || ''),
      day: moneyDay(m.Dateandtimeinandout),
      at: m.Dateandtimeinandout,
      amount: Number(m.amount) || 0,
      kind: m.labourKind || (m.inandout == 1 ? 'bonus' : 'salary'),
      mode: m.modeofpayment || 'cash',
      // Cash-book text is "Name · Advance · note": show just the note here
      note: m.labourKind ? String(m.comment || '').replace(/ \(E\)$/, '').split(' · ').slice(2).join(' · ') : String(m.comment || '')
    }))
    .sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
}

// Everything given to one worker, day by day: payments made on the labour page plus the ones
// typed in Money in/out with the worker's name in the comment ("MADAN", "nanku adv").
// Only read: nothing is changed, and typed ones do not enter the salary sum.
const escRx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Words that mean this worker in a comment: the first name (the full name if two workers share it)
// and the other spellings written on the worker's page.
function namesOf(w, workers) {
  const clean = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const full = clean(w.name), first = full.split(' ')[0];
  const same = workers.some(o => String(o._id) !== String(w._id) && clean(o.name).split(' ')[0] === first);
  return [first.length < 3 || same ? full : first, ...String(w.aka || '').split(',').map(clean)].filter(n => n.length > 1);
}
const nameRx = names => new RegExp('(^|[^a-z])(' + names.map(n => n.split(' ').map(escRx).join('\\s+')).join('|') + ')([^a-z]|$)', 'i');
// Map: worker id -> payments, oldest first
async function givenFor(list, fromYm, toYm) {
  const workers = await Labour.find({}).select('name').lean();
  const who = list.map(w => ({ id: String(w._id), rx: nameRx(namesOf(w, workers)), linked: new Set((w.advances || []).map(String)) }));
  const out = new Map(who.map(x => [x.id, []]));
  if (!who.length) return out;
  const rows = await moneyinandout.find({
    Dateandtimeinandout: { $gte: new Date(fromYm + '-01T00:00:00Z'), $lt: new Date(Pay.addMonths(toYm, 1) + '-01T00:00:00Z') },
    inandout: 0,
    $or: [
      { labour: { $in: list.map(w => w._id) } }, { _id: { $in: list.flatMap(w => w.advances || []) } },
      { labour: null, receipt: null, driver: null, vehicle: null, comment: nameRx(list.flatMap(w => namesOf(w, workers))) }
    ]
  }).select('Dateandtimeinandout amount modeofpayment comment labour transactionType').sort({ Dateandtimeinandout: 1, _id: 1 }).lean();
  const anyLinked = new Set(who.flatMap(x => [...x.linked]));
  rows.forEach(m => {
    const id = String(m._id), paidOnPage = !!m.labour || anyLinked.has(id);
    // "recipt clear TT/…", sales and purchases are money of a customer, not of the worker
    const typed = !paidOnPage && !/\bTT\//i.test(m.comment || '') && !['Rent', 'Business Sale', 'Material Buy'].includes(m.transactionType);
    who.forEach(x => {
      const onPage = String(m.labour || '') === x.id || x.linked.has(id);
      if (!onPage && !(typed && x.rx.test(m.comment || ''))) return;
      out.get(x.id).push({
        id, onPage, day: moneyDay(m.Dateandtimeinandout), time: moment.utc(m.Dateandtimeinandout).format('h:mm a'),
        amount: Number(m.amount) || 0, mode: m.modeofpayment || 'cash', text: String(m.comment || '').replace(/ *\(E\)$/i, '').trim()
      });
    });
  });
  return out;
}
// This month's total given to each worker who has no salary (list and register pages)
async function givenTotals(workers, ym) {
  const m = await givenFor(workers.filter(w => w.payType === 'work'), ym, ym);
  return new Map([...m].map(([id, l]) => [id, l.reduce((a, g) => a + g.amount, 0)]));
}
const kindsFor = w => (w.payType === 'work' ? { salary: 'Day pay', advance: 'Advance', bonus: 'Bonus' } : Pay.KINDS);

async function daysFor(workers, from, to) {
  const q = { labour: { $in: workers.map(w => w._id) } };
  if (from || to) q.day = Object.assign({}, from ? { $gte: from } : {}, to ? { $lte: to } : {});
  return LabourDay.find(q).sort({ day: 1 }).lean();
}

// Everything about each worker's money, for the list and register pages
async function sheetFor(workers, untilYm) {
  const [days, pays] = await Promise.all([daysFor(workers), paymentsFor(workers)]);
  const t = today();
  return workers.map(w => {
    const id = String(w._id);
    const myDays = days.filter(d => String(d.labour) === id);
    const myPays = pays.filter(p => p.labour === id);
    const all = Pay.computeAll(terms(w), myDays, myPays, t, untilYm);
    return { w, days: myDays, pays: myPays, all };
  });
}

function workerFromForm(body) {
  const payType = ['daily', 'work'].includes(body.payType) ? body.payType : 'monthly';
  const off = parseInt(body.weeklyOff, 10);
  return {
    name: text(body.name || body.labourname || body.clientName, 100),
    phoneno: text(body.phoneno || body.phno, 20).replace(/[^\d+\s-]/g, ''),
    aka: text(body.aka, 200),
    role: text(body.role, 60),
    address: text(body.address, 300),
    details: text(body.details || body.labourdetails, 1000),
    payType,
    salary: money(body.salary),
    dailyWage: money(payType === 'work' ? body.usualPay : body.dailyWage),
    overtimeRate: money(body.overtimeRate),
    weeklyOff: payType === 'work' ? -1 : off >= -1 && off <= 6 ? off : 0,
    joinedOn: isDay(body.joinedOn) ? moment.tz(body.joinedOn, TZ).startOf('day').toDate() : undefined
  };
}

const roleList = async () => (await Labour.distinct('role')).filter(Boolean).sort();

// ---------------------------------------------------------------------
// List + today's attendance
// ---------------------------------------------------------------------
router.get('/labouraccount', isLoggedIn, async (req, res) => {
  try {
    const t = today();
    const date = isDay(req.query.date) ? req.query.date : t;
    const workers = await Labour.find({}).sort({ active: -1, name: 1 }).lean();
    const month = Pay.ymOf(t);
    const [sheet, given] = await Promise.all([sheetFor(workers), givenTotals(workers, month)]);
    const rows = sheet.map(s => ({
      w: s.w,
      entry: s.days.find(d => d.day === date) || null,
      month: s.all.months.find(m => m.ym === month) || Pay.computeMonth(terms(s.w), month, {}, [], t),
      balance: s.all.balance,
      given: given.get(String(s.w._id)),      // only workers paid day by day
      offToday: s.w.weeklyOff === moment.tz(date, TZ).day()
    }));
    const active = rows.filter(r => r.w.active !== false);
    res.render('labouraccount', {
      rows, active, left: rows.filter(r => r.w.active === false),
      date, today: t, month,
      niceDate: d => moment.tz(d, TZ).format('ddd, D MMM YYYY'),
      monthName: moment.tz(month + '-01', TZ).format('MMMM'),
      prevDay: moment.tz(date, TZ).subtract(1, 'day').format('YYYY-MM-DD'),
      nextDay: moment.tz(date, TZ).add(1, 'day').format('YYYY-MM-DD'),
      STATUS: Pay.STATUS,
      message: req.flash('labour')[0] || ''
    });
  } catch (e) {
    console.error(e);
    res.status(500).send('Internal Server Error');
  }
});

// How many workers are in the shop today: shown in the top bar of every page. Half day counts as present.
router.get('/labour/present.json', isLoggedIn, async (req, res) => {
  try {
    const workers = await Labour.find({ active: { $ne: false } }).select('name').sort({ name: 1 }).lean();
    const marked = new Map((await LabourDay.find({ day: today(), labour: { $in: workers.map(w => w._id) } }).select('labour status').lean()).map(d => [String(d.labour), d.status]));
    const names = (...st) => workers.filter(w => st.includes(marked.get(String(w._id)))).map(w => w.name);
    res.set('Cache-Control', 'no-store').json({ present: names('P', 'H').length, here: names('P'), half: names('H'), away: names('A', 'L', 'O'), unmarked: workers.filter(w => !marked.has(String(w._id))).map(w => w.name) });
  } catch (e) {
    console.error('labour present', e);
    res.status(500).json({ error: 'Could not count' });
  }
});

// Mark one day for one worker. Empty status clears it.
router.post('/labour/:id/day', isLoggedIn, async (req, res) => {
  try {
    const fail = (code, msg) => { res.locals.skipDaybook = true; return wantsJson(req) ? res.status(code).json({ error: msg }) : res.status(code).send(msg); };
    if (!isId(req.params.id)) return fail(404, 'Worker not found');
    const w = await Labour.findById(req.params.id);
    if (!w) return fail(404, 'Worker not found');
    const day = req.body.day;
    if (!isDay(day)) return fail(400, 'Pick a valid date.');
    if (day > moment.tz(TZ).add(60, 'days').format('YYYY-MM-DD')) return fail(400, 'That date is too far ahead.');
    const status = String(req.body.status || '');

    if (!status) {
      await LabourDay.deleteOne({ labour: w._id, day });
    } else {
      if (!Pay.STATUS[status]) return fail(400, 'Unknown attendance.');
      const set = { status, by: req.user._id };
      // Only touch the extra details when the form sent them (the quick buttons don't)
      if ('overtime' in req.body) set.overtime = Math.min(24, Math.max(0, Number(req.body.overtime) || 0));
      if ('site' in req.body) set.site = text(req.body.site, 120);
      if ('work' in req.body) set.work = text(req.body.work, 300);
      if (status === 'A' || status === 'O' || status === 'L') set.overtime = 0;
      await LabourDay.updateOne({ labour: w._id, day }, { $set: set }, { upsert: true, runValidators: true });
      // Worked before the joining date we had: move the joining date back
      if (!w.joinedOn || ymd(w.joinedOn) > day) { w.joinedOn = moment.tz(day, TZ).startOf('day').toDate(); await w.save(); }
    }

    if (wantsJson(req)) {
      const [s] = await sheetFor([w.toObject()]);
      const m = s.all.months.find(x => x.ym === Pay.ymOf(day)) || {};
      return res.json({ ok: true, status, month: { worked: m.workedDays, earned: m.earned, paid: m.paid, counts: m.counts }, balance: s.all.balance });
    }
    res.redirect(req.body.back && /^\/(labouraccount|detailemployee\/[a-f\d]{24}|labour\/register)(\?[\w=&-]*)?(#[\w-]*)?$/i.test(req.body.back) ? req.body.back : '/detailemployee/' + w._id);
  } catch (e) {
    console.error(e);
    res.status(500).send('Internal Server Error');
  }
});

// Everyone not marked yet on that day: present (or off, if it's their weekly off)
router.post('/labour/attendance/rest-present', isLoggedIn, async (req, res) => {
  try {
    const day = isDay(req.body.day) ? req.body.day : today();
    if (day > today()) { res.locals.skipDaybook = true; req.flash('labour', 'You can only mark everyone present for today or earlier.'); return res.redirect('/labouraccount?date=' + day); }
    // Not the ones paid day by day: they come only on some days
    const workers = await Labour.find({ active: { $ne: false }, payType: { $ne: 'work' } }).lean();
    const done = new Set((await LabourDay.find({ day, labour: { $in: workers.map(w => w._id) } }).select('labour').lean()).map(d => String(d.labour)));
    const wd = moment.tz(day, TZ).day();
    const todo = workers.filter(w => !done.has(String(w._id)) && (!w.joinedOn || ymd(w.joinedOn) <= day));
    if (todo.length) {
      await LabourDay.bulkWrite(todo.map(w => ({
        updateOne: { filter: { labour: w._id, day }, update: { $setOnInsert: { status: w.weeklyOff === wd ? 'O' : 'P', by: req.user._id } }, upsert: true }
      })));
    }
    res.locals.daybookCtx = todo.length + ' worker(s) · ' + moment.tz(day, TZ).format('D MMM');
    if (!todo.length) res.locals.skipDaybook = true;
    req.flash('labour', todo.length ? todo.length + (todo.length === 1 ? ' worker' : ' workers') + ' marked.' : 'Everyone is already marked for this day.');
    res.redirect('/labouraccount?date=' + day);
  } catch (e) {
    console.error(e);
    res.status(500).send('Internal Server Error');
  }
});

// ---------------------------------------------------------------------
// Month register: everyone x every day
// ---------------------------------------------------------------------
router.get('/labour/register', isLoggedIn, async (req, res) => {
  try {
    const t = today();
    const month = isMonth(req.query.month) ? req.query.month : Pay.ymOf(t);
    const first = month + '-01', last = month + '-' + String(Pay.daysIn(month)).padStart(2, '0');
    // Workers who were around that month
    const workers = (await Labour.find({}).sort({ active: -1, name: 1 }).lean())
      .filter(w => ymd(w.joinedOn || w.createdAt) <= last && (w.active !== false || !w.leftOn || ymd(w.leftOn) >= first));
    const [sheet, given] = await Promise.all([sheetFor(workers, month > Pay.ymOf(t) ? month : undefined), givenTotals(workers, month)]);
    const rows = sheet.map(s => ({
      w: s.w,
      days: new Map(s.days.filter(d => d.day >= first && d.day <= last).map(d => [d.day, d])),
      m: s.all.months.find(x => x.ym === month) || Pay.computeMonth(terms(s.w), month, {}, [], t),
      given: given.get(String(s.w._id)),
      joined: terms(s.w).joined, left: terms(s.w).left
    }));
    res.render('labourregister', {
      rows, month, today: t,
      dates: Pay.monthDays(month),
      monthName: moment.tz(first, TZ).format('MMMM YYYY'),
      prev: Pay.addMonths(month, -1), next: Pay.addMonths(month, 1),
      STATUS: Pay.STATUS
    });
  } catch (e) {
    console.error(e);
    res.status(500).send('Internal Server Error');
  }
});

// ---------------------------------------------------------------------
// Add / edit / leave / delete a worker
// ---------------------------------------------------------------------
router.get('/newlabour', isLoggedIn, async (req, res) => {
  res.render('newlabour', { worker: null, roles: await roleList(), today: today(), DAY_NAMES, error: '' });
});

router.post('/newlabour', isLoggedIn, async (req, res) => {
  try {
    const data = workerFromForm(req.body);
    if (!data.name) { res.locals.skipDaybook = true; return res.status(400).render('newlabour', { worker: data, roles: await roleList(), today: today(), DAY_NAMES, error: 'Write the worker\'s name.' }); }
    if (!data.joinedOn) data.joinedOn = moment.tz(TZ).startOf('day').toDate();
    const w = await Labour.create(data);
    res.redirect('/detailemployee/' + w._id);
  } catch (e) {
    console.error(e);
    res.status(500).send('Internal Server Error');
  }
});

router.get('/editemployee/:id', isLoggedIn, async (req, res) => {
  try {
    const w = isId(req.params.id) && await Labour.findById(req.params.id).lean();
    if (!w) return res.status(404).send('Worker not found');
    res.render('newlabour', { worker: w, roles: await roleList(), today: today(), DAY_NAMES, error: '', ymd });
  } catch (e) {
    console.error(e);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/updatelabour/:id', isLoggedIn, async (req, res) => {
  try {
    const w = isId(req.params.id) && await Labour.findById(req.params.id);
    if (!w) { res.locals.skipDaybook = true; return res.status(404).send('Worker not found'); }
    const data = workerFromForm(req.body);
    if (!data.name) { res.locals.skipDaybook = true; return res.redirect('/editemployee/' + w._id); }
    Object.assign(w, data, { joinedOn: data.joinedOn || w.joinedOn });
    // Still working here / left
    const leaving = req.body.active === '0';
    w.active = !leaving;
    w.leftOn = leaving ? (isDay(req.body.leftOn) ? moment.tz(req.body.leftOn, TZ).startOf('day').toDate() : w.leftOn || moment.tz(TZ).startOf('day').toDate()) : undefined;
    await w.save();
    res.redirect('/detailemployee/' + w._id);
  } catch (e) {
    console.error(e);
    res.status(500).send('Internal Server Error');
  }
});

// Deleting removes the worker and their attendance. Payments stay in the cash book.
router.post('/deleteemployee/:id', isLoggedIn, async (req, res) => {
  try {
    const w = isId(req.params.id) && await Labour.findById(req.params.id);
    if (!w) { res.locals.skipDaybook = true; return res.status(404).send('Worker not found'); }
    await LabourDay.deleteMany({ labour: w._id });
    await w.deleteOne();
    req.flash('labour', w.name + ' was deleted. Their payments are still in the cash book.');
    res.redirect('/labouraccount');
  } catch (e) {
    console.error(e);
    res.status(500).send('Internal Server Error');
  }
});
// The old delete was a plain link: send it to the edit page instead of deleting
router.get('/deleteemployee/:id', isLoggedIn, (req, res) => res.redirect(isId(req.params.id) ? '/editemployee/' + req.params.id : '/labouraccount'));

// ---------------------------------------------------------------------
// One worker: month calendar, work log, payments, history
// ---------------------------------------------------------------------
router.get('/detailemployee/:id', isLoggedIn, async (req, res) => {
  try {
    const w = isId(req.params.id) && await Labour.findById(req.params.id).lean();
    if (!w) return res.status(404).send('Worker not found');
    const t = today();
    const month = isMonth(req.query.month) ? req.query.month : Pay.ymOf(t);
    const [s] = await sheetFor([w], month > Pay.ymOf(t) ? month : undefined);
    const m = s.all.months.find(x => x.ym === month) || Object.assign(Pay.computeMonth(terms(w), month, {}, [], t), { open: s.all.balance, close: s.all.balance });
    const first = month + '-01', last = month + '-' + String(Pay.daysIn(month)).padStart(2, '0');
    // What was given, day by day this month, and the totals of the last 6 months
    const givenAll = (await givenFor([w], Pay.addMonths(month, -5), month)).get(String(w._id));
    const given = givenAll.filter(g => Pay.ymOf(g.day) === month);
    const givenDays = [...new Set(given.map(g => g.day))].map(day => {
      const list = given.filter(g => g.day === day);
      return { day, list, total: list.reduce((a, g) => a + g.amount, 0), twice: new Set(list.map(g => g.amount)).size < list.length };
    });
    const givenMonths = Array.from({ length: 6 }, (_, i) => Pay.addMonths(month, i - 5))
      .map(ym => ({ ym, total: givenAll.filter(g => Pay.ymOf(g.day) === ym).reduce((a, g) => a + g.amount, 0) }));
    res.render('detailemployee', {
      givenDays, givenMonths,
      givenTotal: given.reduce((a, g) => a + g.amount, 0),
      givenTyped: given.filter(g => !g.onPage).reduce((a, g) => a + g.amount, 0),
      w, m, month, today: t,
      t: terms(w),
      balance: s.all.balance,
      history: s.all.months.slice().reverse(),
      days: new Map(s.days.filter(d => d.day >= first && d.day <= last).map(d => [d.day, d])),
      workLog: s.days.filter(d => d.day >= first && d.day <= last && (d.site || d.work || d.overtime)).reverse(),
      pays: s.pays.filter(p => p.day >= first && p.day <= last),
      dates: Pay.monthDays(month),
      monthName: moment.tz(first, TZ).format('MMMM YYYY'),
      monthLabel: ym => moment.tz(ym + '-01', TZ).format('MMM YYYY'),
      prev: Pay.addMonths(month, -1), next: Pay.addMonths(month, 1),
      niceDay: d => moment.tz(d, TZ).format('ddd, D MMM'),
      STATUS: Pay.STATUS, KINDS: kindsFor(w), DAY_NAMES,
      message: req.flash('labour')[0] || ''
    });
  } catch (e) {
    console.error(e);
    res.status(500).send('Internal Server Error');
  }
});

// Pay a worker: advance, salary or bonus. Also goes into the cash book as money out.
router.post('/addtransactionlabour/:moneytransaction', isLoggedIn, async (req, res) => {
  try {
    const w = isId(req.params.moneytransaction) && await Labour.findById(req.params.moneytransaction);
    if (!w) { res.locals.skipDaybook = true; return res.status(404).send('Worker not found'); }
    const amount = money(req.body.amount || req.body.amounttr);
    const KINDS = kindsFor(w);
    const kind = KINDS[req.body.kind] ? req.body.kind : w.payType === 'work' ? 'salary' : 'advance';
    const day = isDay(req.body.day) ? req.body.day : today();
    const back = '/detailemployee/' + w._id + '?month=' + Pay.ymOf(day) + '#pay';
    if (!(amount > 0)) { res.locals.skipDaybook = true; req.flash('labour', 'Enter an amount more than ₹0.'); return res.redirect(back); }
    const note = text(req.body.note || req.body.comment, 200);
    const modes = ['cash', 'upi', 'bank', 'cheque', 'paytm', 'other'];
    // Today: the time now. Another day: midday that day, so it sorts sensibly in the cash book.
    const at = day === today() ? moneyNow() : new Date(day + 'T12:00:00Z');
    const entry = await moneyinandout.create({
      inandout: 0,
      amount,
      Dateandtimeinandout: at,
      comment: w.name + ' · ' + KINDS[kind] + (note ? ' · ' + note : ''),
      modeofpayment: modes.includes(req.body.mode) ? req.body.mode : 'cash',
      transactionType: 'Staff & Labour Payments',
      labour: w._id,
      labourKind: kind
    });
    await Labour.updateOne({ _id: w._id }, { $push: { advances: entry._id } });
    const io = req.app.get('io');
    if (io) io.emit('moneyUpdated', { id: String(entry._id) });
    req.flash('labour', KINDS[kind] + ' of ₹' + amount.toLocaleString('en-IN') + ' saved.');
    res.redirect(back);
  } catch (e) {
    console.error('Labour payment failed:', e);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/labour/pay/:payId/delete', isLoggedIn, async (req, res) => {
  try {
    const m = isId(req.params.payId) && await moneyinandout.findById(req.params.payId);
    const owner = m && await Labour.findOne({ $or: [{ _id: m.labour || null }, { advances: m._id }] });
    if (!m || !owner) { res.locals.skipDaybook = true; return res.status(404).send('Payment not found'); }
    await m.deleteOne();
    await Labour.updateOne({ _id: owner._id }, { $pull: { advances: m._id } });
    req.flash('labour', 'Payment deleted (also removed from the cash book).');
    res.redirect('/detailemployee/' + owner._id + '?month=' + Pay.ymOf(moneyDay(m.Dateandtimeinandout) || today()) + '#pay');
  } catch (e) {
    console.error(e);
    res.status(500).send('Internal Server Error');
  }
});

module.exports = router;
module.exports.namesOf = namesOf;   // which typed names mean a worker: also used for drivers (routes/charges.js)
module.exports.nameRx = nameRx;
