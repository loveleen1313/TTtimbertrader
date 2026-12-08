/*
  Quick-add parser for tasks. Shared by the browser (live preview) and the server (saving),
  so both always read a line the same way.

    "Pay electricity bill tomorrow !high #home"      -> due tomorrow, high, tag home
    "Collect cheque from Gupta ji @shraddha fri"     -> given to Shraddha, due Friday
    "Check stock every monday #yard"                 -> repeats weekly, first due next Monday
    "Bank deposit 15/12 @all"                        -> given to everyone, due 15 Dec

  Anywhere in the line:  !high !low  #tag  @name @all @me
  At the end of the line: today, tomorrow, mon..sun, next week, in 3 days, 3d, 15/12, 15 dec,
                          daily, weekly, monthly, every weekday, every monday ...
  Dates are worked out from `today` ('YYYY-MM-DD', India time) and returned the same way.
*/
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TaskParse = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DAY_NAMES = [
    ['sun', 'sunday'], ['mon', 'monday'], ['tue', 'tues', 'tuesday'], ['wed', 'wednesday'],
    ['thu', 'thur', 'thurs', 'thursday'], ['fri', 'friday'], ['sat', 'saturday']
  ];
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  const toUTC = ymd => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const ymdOf = dt => dt.toISOString().slice(0, 10);
  const addDays = (ymd, n) => { const dt = toUTC(ymd); dt.setUTCDate(dt.getUTCDate() + n); return ymdOf(dt); };
  const weekdayOf = ymd => toUTC(ymd).getUTCDay();
  const dayIndex = w => DAY_NAMES.findIndex(names => names.includes(w));
  // Next given weekday strictly after today (today being Monday, "mon" means next Monday)
  const nextWeekday = (today, idx) => addDays(today, ((idx - weekdayOf(today) + 7) % 7) || 7);
  const validDate = (y, m, d) => { const dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? ymdOf(dt) : null; };
  // A day/month without a year means the next time that date comes round
  const upcoming = (today, d, m, y) => {
    if (y) return validDate(y < 100 ? 2000 + y : y, m, d);
    const thisYear = Number(today.slice(0, 4));
    const first = validDate(thisYear, m, d);
    return first && first >= today ? first : validDate(thisYear + 1, m, d);
  };

  // Phrases at the end of a line. Each returns {due} or {repeat} (or both), or null.
  function readTail(phrase, today) {
    let m;
    const p = phrase.replace(/^(by|on|due|before)\s+/, '');
    if (/^(daily|every ?day)$/.test(p)) return { repeat: 'daily' };
    if (/^(every )?week ?days?$|^every working day$/.test(p)) return { repeat: 'weekdays' };
    if (/^(weekly|every week)$/.test(p)) return { repeat: 'weekly' };
    if (/^(monthly|every month)$/.test(p)) return { repeat: 'monthly' };
    if ((m = p.match(/^every ([a-z]+)$/)) && dayIndex(m[1]) >= 0) return { repeat: 'weekly', due: nextWeekday(today, dayIndex(m[1])) };
    if (/^(today|tod|tonight)$/.test(p)) return { due: today };
    if (/^(tomorrow|tmrw|tmr|tomo)$/.test(p)) return { due: addDays(today, 1) };
    if (/^day after tomorrow$/.test(p)) return { due: addDays(today, 2) };
    if (/^next week$/.test(p)) return { due: nextWeekday(today, 1) };
    if (/^next month$/.test(p)) { const dt = toUTC(today); dt.setUTCMonth(dt.getUTCMonth() + 1, 1); return { due: ymdOf(dt) }; }
    if ((m = p.match(/^(?:in )?(\d{1,3}) ?(d|days?)$/))) return { due: addDays(today, Number(m[1])) };
    if ((m = p.match(/^(?:in )?(\d{1,2}) ?(w|wks?|weeks?)$/))) return { due: addDays(today, 7 * Number(m[1])) };
    if ((m = p.match(/^(?:next |this )?([a-z]+)$/)) && dayIndex(m[1]) >= 0) return { due: nextWeekday(today, dayIndex(m[1])) };
    if ((m = p.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/))) {
      const due = upcoming(today, Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : 0);
      return due ? { due } : null;
    }
    if ((m = p.match(/^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3})[a-z]*$/)) && MONTHS.includes(m[2])) {
      const due = upcoming(today, Number(m[1]), MONTHS.indexOf(m[2]) + 1, 0);
      return due ? { due } : null;
    }
    if ((m = p.match(/^([a-z]{3})[a-z]* (\d{1,2})(?:st|nd|rd|th)?$/)) && MONTHS.includes(m[1])) {
      const due = upcoming(today, Number(m[2]), MONTHS.indexOf(m[1]) + 1, 0);
      return due ? { due } : null;
    }
    return null;
  }

  function findPerson(query, users) {
    const q = query.toLowerCase();
    const first = u => String(u.fullname || '').trim().toLowerCase().split(/\s+/)[0] || '';
    const exact = users.filter(u => String(u.username || '').toLowerCase() === q || first(u) === q);
    if (exact.length === 1) return exact[0];
    const starts = users.filter(u => String(u.username || '').toLowerCase().startsWith(q) || String(u.fullname || '').toLowerCase().startsWith(q));
    return starts.length === 1 ? starts[0] : null;
  }

  function parse(text, opts) {
    opts = opts || {};
    const today = opts.today;
    const users = opts.users || [];
    const out = { title: '', priority: 'normal', tags: [], due: null, repeat: '', assignee: null, assigneeName: '', unknown: [] };
    const keep = [];

    String(text || '').trim().split(/\s+/).filter(Boolean).forEach(word => {
      const w = word.toLowerCase();
      if (/^(!high|!h|!!|!urgent)$/.test(w)) { out.priority = 'high'; return; }
      if (/^(!low|!l)$/.test(w)) { out.priority = 'low'; return; }
      if (/^#[\p{L}\p{N}_-]{1,30}$/u.test(word)) {
        const tag = w.slice(1);
        if (!out.tags.includes(tag) && out.tags.length < 10) out.tags.push(tag);
        return;
      }
      if (/^@[\p{L}\p{N}_.-]{1,40}$/u.test(word)) {
        const q = w.slice(1);
        if (/^(all|everyone|team)$/.test(q)) { out.assignee = 'all'; out.assigneeName = 'Everyone'; return; }
        if (/^(me|myself)$/.test(q)) { out.assignee = opts.me || null; out.assigneeName = 'Me'; return; }
        const person = findPerson(q, users);
        if (person) { out.assignee = String(person._id); out.assigneeName = person.fullname || person.username; return; }
        out.unknown.push(word);            // keep it in the title so nothing is lost
      }
      keep.push(word);
    });

    // Dates and repeats are only read from the end, so "Call Monday Traders" keeps its name
    if (today) {
      let found = true;
      while (found && keep.length > 1) {
        found = false;
        for (const size of [3, 2, 1]) {
          if (keep.length - size < 1) continue;
          const phrase = keep.slice(-size).join(' ').toLowerCase().replace(/[.,;]+$/, '');
          const hit = readTail(phrase, today);
          if (!hit || (hit.due && out.due) || (hit.repeat && out.repeat)) continue;
          if (hit.due) out.due = hit.due;
          if (hit.repeat) out.repeat = hit.repeat;
          keep.splice(keep.length - size, size);
          found = true;
          break;
        }
      }
    }

    out.title = keep.join(' ').replace(/\s+[-–,:]$/, '').trim();
    return out;
  }

  // Next due date for a repeating task, after `from` and never on or before today
  function nextDue(repeat, from, today) {
    const step = d => {
      if (repeat === 'daily') return addDays(d, 1);
      if (repeat === 'weekdays') { let n = addDays(d, 1); if (weekdayOf(n) === 0) n = addDays(n, 1); return n; }   // Mon–Sat
      if (repeat === 'weekly') return addDays(d, 7);
      if (repeat === 'monthly') {
        const [y, m, day] = d.split('-').map(Number);
        const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();   // keep the 31st as the last day of short months
        return ymdOf(new Date(Date.UTC(y, m, Math.min(day, last))));
      }
      return null;
    };
    let next = step(from || today);
    for (let i = 0; next && next <= today && i < 400; i++) next = step(next);
    return next;
  }

  const REPEAT_LABELS = { daily: 'Every day', weekdays: 'Every working day', weekly: 'Every week', monthly: 'Every month' };
  return { parse, nextDue, addDays, REPEAT_LABELS };
});
