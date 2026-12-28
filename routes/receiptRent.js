// Rent worked out for one receipt, using the same rules as the bill (print3)
// and the receipts list (receiptall):
//  - general / farma: each part runs from its start day to its end day (both days counted);
//    after a return the next part starts the next day, or the same day if the return is marked MT.
//  - scaffolding: package rate x sets covers the package days (minimum charge), then the
//    per-day rate x sets for each extra day; it stops at the return date once returned
//    (the day before, if the return is marked MT).
// Dates are stored as Indian time written as UTC, so "today" is now + 5:30.

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_MS = 5.5 * 60 * 60 * 1000;
const num = v => Number(v) || 0;

function billRent(outDate, qty, rent, returns, retQtyKey) {
  qty = num(qty); rent = num(rent); returns = returns || [];
  if (!outDate || isNaN(new Date(outDate))) return 0;
  const totalIn = returns.reduce((s, r) => s + (parseInt(r && r[retQtyKey], 10) || 0), 0);
  if (totalIn === 0) {
    const d = new Date(outDate); d.setUTCHours(0, 0, 0, 0);
    return qty * rent * (Math.floor((Date.now() + IST_MS - d.getTime()) / DAY_MS) + 1);
  }
  const parts = totalIn == qty ? returns.length : returns.length + 1;
  let working = qty, total = 0;
  for (let i = 0; i < parts; i++) {
    let start;
    if (i === 0) start = new Date(outDate);
    else {
      start = new Date(returns[i - 1].returndateAt);
      if (returns[i - 1].mtTick != 'on') start = new Date(start.getTime() + DAY_MS);
    }
    if (isNaN(start)) continue;
    start.setUTCHours(0, 0, 0, 0);
    const end = returns[i] && returns[i].returndateAt ? new Date(returns[i].returndateAt) : new Date();
    const days = Math.floor((end.getTime() - start.getTime()) / DAY_MS);
    total += rent * working * (returns[i] && returns[i].mtTick == 'on' ? days : days + 1);
    if (returns[i]) working -= num(returns[i][retQtyKey]);
  }
  return total;
}

// The lines of the bill for one general item or farma: every part with its start, end, pieces and days counted.
// Same rules as billRent; the GST bill prints these. retQtyKey: 'quantity' (general) or 'noofsetsfarma' (farma).
function billParts(outDate, qty, returns, retQtyKey) {
  const midnight = d => { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; };
  if (!outDate || isNaN(new Date(outDate))) return [];
  const parts = [], today = midnight(Date.now() + IST_MS);
  let start = midnight(outDate), left = num(qty);
  (returns || []).filter(r => r && r.returndateAt && num(r[retQtyKey]) > 0).forEach(r => {
    const end = midnight(r.returndateAt), mt = r.mtTick === 'on';
    parts.push({ start, end, mt, open: false, qty: left, days: Math.round((end - start) / DAY_MS) + (mt ? 0 : 1) });
    left -= num(r[retQtyKey]);
    start = mt ? end : new Date(end.getTime() + DAY_MS);
  });
  if (left > 0) parts.push({ start, end: today, mt: false, open: true, qty: left, days: Math.round((today - start) / DAY_MS) + 1 });
  return parts;
}

// Came back before 10 am (MT): that day is not counted. Material given that same day still pays one day.
const dayNo = d => Math.floor(new Date(d).getTime() / DAY_MS);
const mtFor = (givenAt, when, ticked) => (ticked && !(dayNo(givenAt) >= dayNo(when)) ? 'on' : undefined);

// What closing before 10 am takes off: today's rent of the general items still out
function lastDayRent(receipt) {
  const today = dayNo(Date.now() + IST_MS);
  return (receipt.generalitemreceipt || []).reduce((sum, item) => {
    if (!item || !(dayNo(item.Dateandtime) < today)) return sum;
    const out = num(item.Quantity) - (item.onngoing || []).reduce((s, r) => s + num(r && r.quantity), 0);
    return out > 0 ? sum + out * num(item.rent) : sum;
  }, 0);
}

// Days counted so far for a date (the out day counts as day 1)
function daysSince(date) {
  const d = new Date(date); d.setUTCHours(0, 0, 0, 0);
  return Math.floor((Date.now() + IST_MS - d.getTime()) / DAY_MS) + 1;
}

function summarise(receipt) {
  let rent = 0;
  let dailyFlat = 0;          // rent per day from general / farma still out
  let open = false;           // something is still with the customer
  let ahead = 0;              // package rent of days that have not come yet (it is all in the bill from day 1)
  const scaff = [];           // scaffolding still out: { sets, perDay, daysLeftInPackage }

  (receipt.generalitemreceipt || []).forEach(item => {
    if (!item) return;
    const returns = item.onngoing || [];
    rent += billRent(item.Dateandtime, item.Quantity, item.rent, returns, 'quantity');
    const out = num(item.Quantity) - returns.reduce((s, r) => s + num(r && r.quantity), 0);
    if (out > 0) { open = true; dailyFlat += out * num(item.rent); }
  });

  (receipt.farmaitemreceipt || []).forEach(item => {
    if (!item) return;
    const returns = item.onngoing || item.ongoing || [];
    rent += billRent(item.Dateandtimefarma, item.noofsetsfarma, item.rentpersetfarma, returns, 'noofsetsfarma');
    const out = num(item.noofsetsfarma) - returns.reduce((s, r) => s + num(r && r.noofsetsfarma), 0);
    if (out > 0) { open = true; dailyFlat += out * num(item.rentpersetfarma); }
  });

  (receipt.scaffoldingitemreceipt || []).forEach(item => {
    if (!item || !item.Dateandtimescaffolding || isNaN(new Date(item.Dateandtimescaffolding))) return;
    const sets = num(item.quantityscaffolding);
    const packageRate = num(item.rentmultipledayscaffolding);
    const perDay = num(item.rateafterdayscaffolding);
    const packageDays = num(item.numberofdayscaffolding);
    const ret = item.returnscaffolding && item.returnscaffolding[0] && item.returnscaffolding[0].Dateandtimescaffoldingreturn;

    let daysUsed;
    if (ret && !isNaN(new Date(ret))) {
      const start = new Date(item.Dateandtimescaffolding); start.setUTCHours(0, 0, 0, 0);
      const end = new Date(ret); end.setUTCHours(0, 0, 0, 0);
      daysUsed = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
      if (item.returnscaffolding[0].mtTick === 'on') daysUsed = Math.max(1, daysUsed - 1);
    } else {
      daysUsed = daysSince(item.Dateandtimescaffolding);
      open = true;
      scaff.push({ sets, perDay, daysLeftInPackage: Math.max(0, packageDays - daysUsed) });
      if (packageDays > daysUsed) ahead += packageRate * sets * Math.min(1, (packageDays - daysUsed) / packageDays);
    }
    rent += packageRate * sets;
    if (daysUsed > packageDays) rent += perDay * sets * (daysUsed - packageDays);
  });

  const extra = (receipt.additionalcharges || []).reduce((s, c) => s + num(c && c.additionalchargesCost), 0);
  const advance = require('./receiptMoney').held(receipt.moneyreceipt);   // pending money is not counted
  const due = rent + extra;
  const remaining = advance - due;

  // Rent from tomorrow on, per day (scaffolding still inside its package costs nothing extra yet)
  const costOnDay = d => dailyFlat + scaff.reduce((s, x) => s + (d > x.daysLeftInPackage ? x.sets * x.perDay : 0), 0);
  const dailyNow = costOnDay(1);
  const dailyLater = costOnDay(Infinity);

  const { runway, coveredTill } = lasts(remaining, costOnDay);

  return { rent, extra, due, advance, remaining, dailyNow, dailyLater, runway, coveredTill, costOnDay, ahead, open, danger: dangerOf(due, ahead, advance, open) };
}

// The danger mark of the receipts list: how much of the advance is used up. A package (3666 for 30 days) is used
// day by day here, so it is not in danger on its first day; a bill bigger than the advance always is.
// When all material is back the bill does not grow any more, so only a bill bigger than the advance is in danger.
function dangerOf(due, ahead, advance, open) {
  if (Math.round(due * 100) > Math.round(advance * 100)) return 'Extremely Danger';
  if (!open) return '';
  const used = (due - ahead) / advance;
  return used > 0.75 ? 'Danger' : used > 0.5 ? 'Moderate Danger' : '';
}

// How many more days this money covers. costOnDay(d): the rent of the d-th day from today.
// null = nothing is charging rent any more
function lasts(remaining, costOnDay) {
  let runway = null;
  if (costOnDay(Infinity) > 0 || costOnDay(1) > 0) {
    if (Math.round(remaining * 100) < 0) runway = 0;   // exactly 0 left can still be covered by a package
    else {
      let left = remaining, d = 0;
      while (d < 3650) { const c = costOnDay(d + 1); if (c > left) break; left -= c; d++; }
      runway = d;
    }
  }
  const today = new Date(Date.now() + IST_MS); today.setUTCHours(0, 0, 0, 0);
  return { runway, coveredTill: runway ? new Date(today.getTime() + runway * DAY_MS) : null };
}

// Several receipts of one customer as one account: what is left on one pays for the other
function together(list) {
  const sum = k => list.reduce((t, m) => t + m[k], 0), remaining = sum('remaining');
  return { rent: sum('rent'), extra: sum('extra'), due: sum('due'), advance: sum('advance'), remaining, danger: dangerOf(sum('due'), sum('ahead'), sum('advance'), list.some(m => m.open)), dailyNow: sum('dailyNow'), ...lasts(remaining, d => list.reduce((t, m) => t + m.costOnDay(d), 0)) };
}

module.exports = { summarise, together, billRent, billParts, mtFor, lastDayRent };
