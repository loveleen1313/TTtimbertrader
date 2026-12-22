// How much a worker has earned and been paid, month by month. Plain functions, no database.
//
// Monthly salary: the month's salary, less one day's pay (salary / days in month) for each
//   absent day and half a day's pay for each half day. Days not marked count as worked, so
//   you only need to mark absences. Before joining and after leaving is not paid.
// Daily wage: paid for each day marked Present or Leave, half for a half day. Unmarked = not paid.
// Work (no salary, paid day by day): what they were given is what they earned, so nothing is ever owed.
// Monthly and daily: overtime hours x overtime rate. A bonus counts as earned and as paid.
// Balance: everything earned minus everything paid, carried from month to month.
//   Positive = you owe them. Negative = they have taken more advance than they've earned.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ymOf = ymd => ymd.slice(0, 7);
const daysIn = ym => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const monthDays = ym => Array.from({ length: daysIn(ym) }, (_, i) => ym + '-' + String(i + 1).padStart(2, '0'));
const weekdayOf = ymd => new Date(ymd + 'T00:00:00Z').getUTCDay();
const round = n => Math.round(n);

const KINDS = { advance: 'Advance', salary: 'Salary', bonus: 'Bonus' };
const STATUS = {
  P: { label: 'Present', short: 'P' },
  H: { label: 'Half day', short: '½' },
  A: { label: 'Absent', short: 'A' },
  L: { label: 'Paid leave', short: 'L' },
  O: { label: 'Off / holiday', short: 'O' }
};

// One month. days: Map or object of 'YYYY-MM-DD' -> { status, overtime }.
// pays: [{ day: 'YYYY-MM-DD', amount, kind }] for this month. dates as 'YYYY-MM-DD' strings.
function computeMonth(w, ym, days, pays, today) {
  const get = d => (days instanceof Map ? days.get(d) : days[d]);
  const first = ym + '-01', last = ym + '-' + String(daysIn(ym)).padStart(2, '0');
  let start = first, end = last;
  if (w.joined && w.joined > start) start = w.joined;
  if (today && today < end) end = today;
  if (w.left && w.left < end) end = w.left;

  const counts = { P: 0, H: 0, A: 0, L: 0, O: 0, unmarked: 0 };
  let overtime = 0, periodDays = 0;
  if (start <= end) {
    monthDays(ym).forEach(d => {
      if (d < start || d > end) return;
      periodDays++;
      const e = get(d);
      if (e && STATUS[e.status]) { counts[e.status]++; overtime += Number(e.overtime) || 0; } else counts.unmarked++;
    });
  }

  const byWork = w.payType === 'work';
  let paidDays, perDay;
  if (byWork) {
    perDay = 0;
    paidDays = counts.P + counts.H / 2;
  } else if (w.payType === 'daily') {
    perDay = Number(w.dailyWage) || 0;
    paidDays = counts.P + counts.L + counts.H / 2;
  } else {
    perDay = (Number(w.salary) || 0) / daysIn(ym);
    paidDays = Math.max(0, periodDays - counts.A - counts.H / 2);
  }
  const base = perDay * paidDays;
  const overtimePay = byWork ? 0 : overtime * (Number(w.overtimeRate) || 0);
  const byKind = { advance: 0, salary: 0, bonus: 0 };
  (pays || []).forEach(p => { byKind[KINDS[p.kind] ? p.kind : 'salary'] += Number(p.amount) || 0; });
  const paid = round(byKind.advance + byKind.salary + byKind.bonus);
  const earned = byWork ? paid : round(base + overtimePay + byKind.bonus);

  return {
    ym, start, end, periodDays, counts, overtime,
    perDay: Math.round(perDay * 100) / 100,
    paidDays, base: round(base), overtimePay: round(overtimePay), bonus: round(byKind.bonus),
    earned, paid, byKind,
    workedDays: counts.P + counts.H / 2 + (w.payType === 'daily' || byWork ? 0 : counts.unmarked)
  };
}

// Every month from the first one that matters to `untilYm` (default: today's month), with the
// balance carried along. dayList: [{ day, status, overtime }], payList: [{ day, amount, kind }].
function computeAll(w, dayList, payList, today, untilYm) {
  const days = new Map(dayList.map(d => [d.day, d]));
  const paysByMonth = new Map();
  payList.forEach(p => { const k = ymOf(p.day); if (!paysByMonth.has(k)) paysByMonth.set(k, []); paysByMonth.get(k).push(p); });

  const candidates = [w.joined, dayList.length && dayList.reduce((a, d) => (d.day < a ? d.day : a), dayList[0].day), payList.length && payList.reduce((a, p) => (p.day < a ? p.day : a), payList[0].day), today]
    .filter(x => typeof x === 'string' && DAY.test(x));
  let ym = ymOf(candidates.sort()[0]);
  const lastYm = untilYm || ymOf(w.left && w.left < today ? w.left : today);
  const lastPay = payList.reduce((a, p) => (ymOf(p.day) > a ? ymOf(p.day) : a), lastYm);
  const stop = lastPay > lastYm ? lastPay : lastYm;

  const months = [];
  let balance = 0;
  for (let guard = 0; ym <= stop && guard < 600; guard++, ym = addMonths(ym, 1)) {
    const m = computeMonth(w, ym, days, paysByMonth.get(ym) || [], today);
    m.open = balance;
    balance += m.earned - m.paid;
    m.close = balance;
    months.push(m);
  }
  return { months, balance };
}

module.exports = { computeMonth, computeAll, daysIn, addMonths, monthDays, weekdayOf, ymOf, KINDS, STATUS };
