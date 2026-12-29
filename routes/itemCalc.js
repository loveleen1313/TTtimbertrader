// Item-wise rent, movement and forecast, worked out from every receipt (all the way back).
//
// Rent follows the bill (print3):
//   general item  rent per piece per day × pieces still out, from the issue day to each return day
//                 (both days counted; a return marked "MT" does not count its return day)
//   farma         rent per set per day × sets still out, same day counting, returns by sets
//   scaffolding   package (rent × sets) charged on the issue day for the package days, then the
//                 rate after × sets for every extra day until the set comes back
// Dates are stored as Indian wall-clock time marked UTC, so a day = floor(time / 24h).
// A cleared receipt (final = 1) means everything came back, also when nobody entered the return: those pieces
// count as back on the day it was cleared.
// Receipts that were cleared with pieces never returned are treated as ended on
// their last return day (their rent stops there).
const { keyOf, PLATES, SCAFF_PARTS } = require('./stockCalc');
const { isPending } = require('./receiptMoney');

const DAY = 86400000;
const S = v => String(v == null ? '' : v);
const num = v => Number(v) || 0;
const dayOf = d => { if (!d) return null; const t = new Date(d).getTime(); return Number.isFinite(t) ? Math.floor(t / DAY) : null; };
const todayDay = () => Math.floor((Date.now() + 19800000) / DAY);
const dayStr = d => new Date(d * DAY).toISOString().slice(0, 10);
const strDay = s => Math.floor(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY);
const monthOfDay = d => dayStr(d).slice(0, 7);
const overlap = (s, e, a, b) => Math.max(0, Math.min(e, b) - Math.max(s, a) + 1);
// Scaffolding return lines keep Ledger 6.5ft in a differently named field
const RET_FIELD = { ledger6ft5inchno: 'currentLedger6ft5in' };
const retQty = (ret, f) => num(ret[f]) || num(RET_FIELD[f] && ret[RET_FIELD[f]]);

const STALE_DAYS = 90;
const FARMA = { key: 'FARMASETS', name: 'Farma (sets)' };
const SCAFF = { key: 'SCAFFOLDINGSETS', name: 'Scaffolding (sets)' };

// ---------- build once from the raw records ----------
function build(raw) {
  const byId = list => new Map((list || []).map(x => [S(x._id), x]));
  const gOut = byId(raw.generalOuts), rets = byId(raw.returns), fOut = byId(raw.farmaOuts), fIn = byId(raw.farmaIns);
  const cOut = byId(raw.scaffOuts), cIn = byId(raw.scaffIns), chg = byId(raw.charges), clients = byId(raw.clients);
  const today = todayDay();

  // Item list: display names, pieces owned, list rent
  const catalog = new Map();
  for (const i of raw.items || []) {
    const k = keyOf(i.itemName); if (!k) continue;
    const c = catalog.get(k) || { name: S(i.itemName).trim(), owned: 0, rate: 0 };
    if (num(i.totalQuantity) > 0) c.owned += num(i.totalQuantity);
    if (!c.rate && num(i.rentPrice) > 0) c.rate = num(i.rentPrice);
    catalog.set(k, c);
  }
  const seenNames = new Map();   // key -> Map(name -> count), for items not in the list
  const noteName = (k, n) => { if (!seenNames.has(k)) seenNames.set(k, new Map()); const m = seenNames.get(k); m.set(n, (m.get(n) || 0) + 1); };
  const nameOf = k => {
    if (k === FARMA.key) return FARMA.name;
    if (k === SCAFF.key) return SCAFF.name;
    if (catalog.has(k)) return catalog.get(k).name;
    const m = seenNames.get(k); if (!m) return k;
    return [...m].sort((a, b) => b[1] - a[1])[0][0];
  };

  // Money by receipt (both the receipt's list and the entry's own receipt field)
  const moneyById = byId(raw.money);
  const moneyByReceipt = new Map();
  const addMoney = (rid, m) => { if (!moneyByReceipt.has(rid)) moneyByReceipt.set(rid, new Map()); moneyByReceipt.get(rid).set(S(m._id), m); };
  for (const m of raw.money || []) if (m.receipt) addMoney(S(m.receipt), m);

  const recs = [], blocks = [], scaffs = [], moves = [];
  const packs = [];   // farma and scaffolding counted in sets, out and back (item search)
  // What had to be estimated for old records (shown on the page)
  const issues = { closedUnreturned: 0, closedUnreturnedPieces: 0, noRent: 0, approxRate: 0, farmaProRata: 0 };

  for (const r of raw.receipts || []) {
    const rid = S(r._id);
    const rd = dayOf(r.receiptdate);
    const open = num(r.final) !== 1;
    const cl = r.receiptclientname && clients.get(S(r.receiptclientname));
    const rec = {
      id: rid, no: S(r.receiptChallannumber), client: cl ? S(cl.clientName) : '', phone: cl ? S(cl.phone) : '',
      day: rd, open, parked: open && r.dropbox === 'on', callafter: num(r.callafter), pending: new Map(), rentSoFar: 0, charges: 0,
      moneyIn: 0, moneyOut: 0, lastPay: null, firstDay: null, scaffEnds: []
    };
    for (const id of r.moneyreceipt || []) { const m = moneyById.get(S(id)); if (m) addMoney(rid, m); }
    let lastMoney = null;
    for (const m of (moneyByReceipt.get(rid) || new Map()).values()) {
      const md = dayOf(m.Dateandtimeinandout); if (md != null && md <= today && (lastMoney == null || md > lastMoney)) lastMoney = md;
      if (isPending(m)) continue;   // promised, not received
      if (m.inandout == 1) { rec.moneyIn += num(m.amount); const d = dayOf(m.Dateandtimeinandout); if (d != null && (rec.lastPay == null || d > rec.lastPay)) rec.lastPay = d; }
      else rec.moneyOut += num(m.amount);
    }
    for (const id of r.additionalcharges || []) { const c = chg.get(S(id)); if (c) rec.charges += num(c.additionalchargesCost); }

    const gl = (r.generalitemreceipt || []).map(id => gOut.get(S(id))).filter(Boolean);
    const fl = (r.farmaitemreceipt || []).map(id => fOut.get(S(id))).filter(Boolean);
    const cl2 = (r.scaffoldingitemreceipt || []).map(id => cOut.get(S(id))).filter(Boolean);
    const retsOf = (line, map, field) => (line[field] || []).map(id => map.get(S(id))).filter(Boolean);

    // last activity day: where rent stops for a cleared receipt with pieces never returned
    let last = rd;
    const bumpLast = d => { if (d != null && (last == null || d > last)) last = d; };
    gl.forEach(g => { bumpLast(dayOf(g.Dateandtime)); retsOf(g, rets, 'onngoing').forEach(x => bumpLast(dayOf(x.returndateAt))); });
    fl.forEach(f => { bumpLast(dayOf(f.Dateandtimefarma)); retsOf(f, fIn, 'onngoing').forEach(x => bumpLast(dayOf(x.returndateAt))); });
    cl2.forEach(c => { bumpLast(dayOf(c.Dateandtimescaffolding)); retsOf(c, cIn, 'returnscaffolding').forEach(x => bumpLast(dayOf(x.Dateandtimescaffoldingreturn))); });
    if (last == null) continue;   // receipt with no dates at all
    const endOpen = open ? null : last;
    const clearedOn = lastMoney == null ? last : Math.max(last, lastMoney);
    const allBack = (list, key, n) => { if (!open && n > 0) list.push({ rec, key, day: clearedOn, out: 0, back: n, byClosing: true }); };
    const pend = (k, q) => { if (open && q > 0) rec.pending.set(k, (rec.pending.get(k) || 0) + q); };
    const firstDay = d => { if (d != null && (rec.firstDay == null || d < rec.firstDay)) rec.firstDay = d; };

    // general items
    for (const g of gl) {
      const s = dayOf(g.Dateandtime) != null ? dayOf(g.Dateandtime) : rd;
      const name = S(g.itemoutname).trim(); const k = keyOf(name); if (!k) continue;
      noteName(k, name); firstDay(s);
      const Q = num(g.Quantity);
      // Old lines with no rent written: use the item list's rent (an estimate)
      let rate = num(g.rent);
      if (!rate && Q) { const c = catalog.get(k); if (c && c.rate) { rate = c.rate; issues.approxRate++; } else issues.noRent++; }
      moves.push({ rec, key: k, day: s, out: Q, back: 0 });
      let left = Q;
      const rr = retsOf(g, rets, 'onngoing').sort((a, b) => new Date(a.returndateAt) - new Date(b.returndateAt));
      for (const x of rr) {
        const q = Math.min(num(x.quantity), Math.max(left, 0)); const rdx = dayOf(x.returndateAt);
        if (rdx == null) continue;
        moves.push({ rec, key: k, day: rdx, out: 0, back: num(x.quantity) });
        if (q > 0) blocks.push({ key: k, rec, rate, qty: q, s, e: rdx - (x.mtTick === 'on' ? 1 : 0) });
        left -= q;
      }
      if (left > 0) {
        blocks.push({ key: k, rec, rate, qty: left, s, e: endOpen });
        pend(k, left); allBack(moves, k, left);
        if (!open) { issues.closedUnreturned++; issues.closedUnreturnedPieces += left; }
      }
    }

    // farma (rent by sets; pieces by plate size)
    for (const f of fl) {
      const s = dayOf(f.Dateandtimefarma) != null ? dayOf(f.Dateandtimefarma) : rd;
      firstDay(s);
      const sets = num(f.noofsetsfarma), rate = num(f.rentpersetfarma);
      const plateOut = PLATES.map(n => num(f['plate' + n + 'inchfarma']));
      PLATES.forEach((n, i) => { if (plateOut[i]) moves.push({ rec, key: keyOf('Farma Plate ' + n + '"'), day: s, out: plateOut[i], back: 0 }); });
      if (sets) packs.push({ rec, key: FARMA.key, day: s, out: sets, back: 0 });
      let left = sets; const plateLeft = plateOut.slice();
      const rr = retsOf(f, fIn, 'onngoing').sort((a, b) => new Date(a.returndateAt) - new Date(b.returndateAt));
      for (const x of rr) {
        const rdx = dayOf(x.returndateAt); if (rdx == null) continue;
        const q = Math.min(num(x.noofsetsfarma), Math.max(left, 0));
        if (q > 0) blocks.push({ key: FARMA.key, rec, rate, qty: q, s, e: rdx - (x.mtTick === 'on' ? 1 : 0) });
        if (q > 0) packs.push({ rec, key: FARMA.key, day: rdx, out: 0, back: q });
        left -= q;
        // plates back: as written on the return, else in proportion to the sets returned
        const written = PLATES.map(n => num(x['plate' + n + 'inchfarma']));
        const back = written.some(Boolean) ? written : plateOut.map(p => sets ? Math.round(p * num(x.noofsetsfarma) / sets) : 0);
        if (!written.some(Boolean) && num(x.noofsetsfarma)) issues.farmaProRata++;
        PLATES.forEach((n, i) => { const b = Math.min(back[i], plateLeft[i]); if (b > 0) { moves.push({ rec, key: keyOf('Farma Plate ' + n + '"'), day: rdx, out: 0, back: b }); plateLeft[i] -= b; } });
      }
      if (left > 0) {
        blocks.push({ key: FARMA.key, rec, rate, qty: left, s, e: endOpen });
        allBack(packs, FARMA.key, left);
        if (!open) { issues.closedUnreturned++; }
      }
      PLATES.forEach((n, i) => { if (plateLeft[i] > 0) { pend(keyOf('Farma Plate ' + n + '"'), plateLeft[i]); allBack(moves, keyOf('Farma Plate ' + n + '"'), plateLeft[i]); if (!open) issues.closedUnreturnedPieces += plateLeft[i]; } });
    }

    // scaffolding (package + extra days; pieces by part)
    for (const c of cl2) {
      const s = dayOf(c.Dateandtimescaffolding) != null ? dayOf(c.Dateandtimescaffolding) : rd;
      firstDay(s);
      const sets = num(c.quantityscaffolding), N = Math.max(1, num(c.numberofdayscaffolding));
      const rr = retsOf(c, cIn, 'returnscaffolding').sort((a, b) => new Date(a.Dateandtimescaffoldingreturn) - new Date(b.Dateandtimescaffoldingreturn));
      const firstRet = rr.length ? dayOf(rr[0].Dateandtimescaffoldingreturn) : null;
      const sc = { rec, s, N, P: num(c.rentmultipledayscaffolding) * sets, A: num(c.rateafterdayscaffolding) * sets,
        e: firstRet != null ? firstRet - (rr[0].mtTick === 'on' ? 1 : 0) : endOpen,
        label: 'Scaffolding ' + num(c.lengthoutscaffolding) + "'×" + num(c.heightoutscaffolding) + "'" };
      scaffs.push(sc);
      if (sets) packs.push({ rec, key: SCAFF.key, day: s, out: sets, back: 0 });
      let setsLeft = sets;
      for (const x of rr) { const q = Math.min(num(x.quantityscaffolding), setsLeft), d = dayOf(x.Dateandtimescaffoldingreturn); if (q > 0 && d != null) { packs.push({ rec, key: SCAFF.key, day: d, out: 0, back: q }); setsLeft -= q; } }
      allBack(packs, SCAFF.key, setsLeft);
      if (open && firstRet == null) rec.scaffEnds.push({ day: s + N - 1, label: sc.label });
      for (const [f, name] of SCAFF_PARTS) {
        const out = num(c[f]); if (!out) continue;
        const k = keyOf(name); noteName(k, name);
        moves.push({ rec, key: k, day: s, out, back: 0 });
        let left = out;
        for (const x of rr) { const b = Math.min(retQty(x, f), left); const d = dayOf(x.Dateandtimescaffoldingreturn); if (b > 0 && d != null) { moves.push({ rec, key: k, day: d, out: 0, back: b }); left -= b; } }
        if (left > 0) { pend(k, left); allBack(moves, k, left); if (!open) issues.closedUnreturnedPieces += left; }
      }
    }

    // last time anything happened on it (issue, return or payment)
    rec.lastActivity = Math.max(last, rec.lastPay == null ? last : rec.lastPay);
    recs.push(rec);
  }

  // Open receipts with nothing happening for STALE_DAYS are most likely finished but never cleared:
  // kept apart so they do not swell "on rent", "to collect" and the forecast
  for (const rec of recs) rec.stale = rec.open && today - rec.lastActivity > STALE_DAYS;

  // rent so far per open receipt
  for (const b of blocks) if (b.rec.open) b.rec.rentSoFar += b.rate * b.qty * overlap(b.s, b.e == null ? today : b.e, b.s, today);
  for (const c of scaffs) if (c.rec.open) c.rec.rentSoFar += c.P + c.A * overlap(c.s + c.N, c.e == null ? today : c.e, c.s + c.N, today);

  return { builtAt: Date.now(), today, catalog, nameOf, recs, blocks, scaffs, moves, packs, issues };
}

// ---------- questions asked of the built data ----------
// Rent value per item in days [a, b] (b capped at today)
function rentBetween(D, a, b) {
  const out = new Map();
  const bump = (k, v, u) => { if (!v && !u) return; const x = out.get(k) || { rent: 0, pieceDays: 0 }; x.rent += v; x.pieceDays += u; out.set(k, x); };
  const bc = Math.min(b, D.today);
  if (bc < a) return out;
  for (const x of D.blocks) {
    const d = overlap(x.s, x.e == null ? D.today : x.e, a, bc);
    if (d) bump(x.key, x.rate * x.qty * d, x.qty * d);
  }
  for (const c of D.scaffs) {
    const pkg = c.s >= a && c.s <= bc ? c.P : 0;
    const ext = c.A * overlap(c.s + c.N, c.e == null ? D.today : c.e, a, bc);
    if (pkg || ext) bump(SCAFF.key, pkg + ext, 0);
  }
  return out;
}

// Rent that builds up on each future day if nothing more comes back (open receipts only)
function futureDaily(D, from, to, withStale) {
  const days = [];
  for (let d = from; d <= to; d++) days.push(0);
  const counts = rec => rec.open && (withStale || !rec.stale);
  for (const x of D.blocks) {
    if (x.e != null || !counts(x.rec)) continue;
    const v = x.rate * x.qty;
    for (let d = Math.max(from, x.s); d <= to; d++) days[d - from] += v;
  }
  for (const c of D.scaffs) {
    if (c.e != null || !counts(c.rec)) continue;
    for (let d = Math.max(from, c.s + c.N); d <= to; d++) days[d - from] += c.A;
  }
  return days;
}

function summary(D, startStr, endStr) {
  const A = strDay(startStr), B = strDay(endStr), len = B - A + 1, today = D.today;

  // rent per item: this period and the one before
  const cur = rentBetween(D, A, B), prev = rentBetween(D, A - len, A - 1);
  const rentRows = [...new Set([...cur.keys(), ...prev.keys()])].map(k => {
    const c = cur.get(k) || { rent: 0, pieceDays: 0 }, p = prev.get(k) || { rent: 0 };
    return { key: k, name: D.nameOf(k), rent: c.rent, prevRent: p.rent, avgOut: c.pieceDays / Math.max(1, Math.min(B, today) - A + 1) };
  }).filter(r => r.rent || r.prevRent).sort((a, b) => b.rent - a.rent || b.prevRent - a.prevRent);
  const rentTotal = rentRows.reduce((s, r) => s + r.rent, 0), prevRentTotal = rentRows.reduce((s, r) => s + r.prevRent, 0);

  // pieces: issued / returned in the period, on rent now, who holds them
  const pieces = new Map();
  const row = k => { if (!pieces.has(k)) pieces.set(k, { key: k, name: D.nameOf(k), issued: 0, returned: 0, onRent: 0, onRentStale: 0, holders: [] }); return pieces.get(k); };
  for (const m of D.moves) if (m.day >= A && m.day <= B) { const r = row(m.key); r.issued += m.out; r.returned += m.back; }
  for (const rec of D.recs) {
    if (!rec.open) continue;
    for (const [k, q] of rec.pending) {
      const r = row(k);
      if (rec.stale) { r.onRentStale += q; continue; }
      r.onRent += q;
      r.holders.push({ id: rec.id, no: rec.no, client: rec.client, qty: q, days: rec.firstDay != null ? today - rec.firstDay + 1 : null });
    }
  }
  const pieceRows = [...pieces.values()].map(r => {
    const c = D.catalog.get(r.key);
    r.owned = c ? c.owned : 0;
    r.use = r.owned ? r.onRent / r.owned : null;
    r.holders.sort((a, b) => b.qty - a.qty);
    r.holderCount = r.holders.length;
    r.holders = r.holders.slice(0, 6);
    return r;
  }).filter(r => r.issued || r.returned || r.onRent || r.onRentStale).sort((a, b) => b.onRent - a.onRent || b.issued - a.issued);

  // forecast
  const eom = strDay(dayStr(today).slice(0, 8) + '01') ; // first of this month
  const mStart = new Date(eom * DAY); const endThis = Math.floor(Date.UTC(mStart.getUTCFullYear(), mStart.getUTCMonth() + 1, 0) / DAY);
  const endNext = Math.floor(Date.UTC(mStart.getUTCFullYear(), mStart.getUTCMonth() + 2, 0) / DAY);
  const horizon = Math.max(endNext, today + 60);
  const fut = futureDaily(D, today + 1, horizon, false);
  const futAll = futureDaily(D, today + 1, horizon, true);
  const sumDays = (arr, a, b) => { let s = 0; for (let d = a; d <= b; d++) s += arr[d - today - 1] || 0; return s; };
  const allOpen = D.recs.filter(r => r.open);
  const openRecs = allOpen.filter(r => !r.stale);
  const staleRecs = allOpen.filter(r => r.stale);
  const forecast = {
    perDay: fut[0] || 0, perDayAll: futAll[0] || 0,
    restOfMonth: sumDays(fut, today + 1, endThis), endThisLabel: dayStr(endThis),
    nextMonth: sumDays(fut, endThis + 1, endNext), nextMonthAll: sumDays(futAll, endThis + 1, endNext), nextMonthLabel: dayStr(endThis + 1).slice(0, 7),
    rentSoFar: openRecs.reduce((s, r) => s + r.rentSoFar, 0),
    series: fut.slice(0, 60).map((v, i) => ({ day: dayStr(today + 1 + i), v })),
  };

  // due back / call dates
  const due = [];
  const noDate = [];
  for (const r of openRecs) {
    const cands = [];
    if (r.callafter > 0 && r.day != null) cands.push({ day: r.day + r.callafter, why: 'Call after ' + r.callafter + ' days' });
    r.scaffEnds.forEach(x => cands.push({ day: x.day, why: x.label + ' package ends' }));
    const items = [...r.pending].sort((a, b) => b[1] - a[1]).map(([k, q]) => D.nameOf(k) + ' × ' + q);
    const base = { id: r.id, no: r.no, client: r.client, phone: r.phone, items: items.slice(0, 4), more: Math.max(0, items.length - 4), daysOut: r.firstDay != null ? today - r.firstDay + 1 : null };
    if (cands.length) {
      cands.sort((a, b) => a.day - b.day);
      const c = cands[0];
      due.push(Object.assign(base, { day: c.day, date: dayStr(c.day), why: c.why, late: today - c.day }));
    } else if (r.pending.size) noDate.push(base);
  }
  due.sort((a, b) => a.day - b.day);
  noDate.sort((a, b) => (b.daysOut || 0) - (a.daysOut || 0));

  // to collect on open receipts
  const collectRow = r => ({
    id: r.id, no: r.no, client: r.client, phone: r.phone,
    rent: r.rentSoFar, charges: r.charges, received: r.moneyIn - r.moneyOut,
    balance: r.rentSoFar + r.charges - (r.moneyIn - r.moneyOut),
    lastPay: r.lastPay != null ? dayStr(r.lastPay) : '', quiet: r.lastPay == null ? null : today - r.lastPay,
    lastActivity: dayStr(r.lastActivity), idle: today - r.lastActivity,
    daysOut: r.firstDay != null ? today - r.firstDay + 1 : null, onRent: r.pending.size > 0,
    items: [...r.pending].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, q]) => D.nameOf(k) + ' × ' + q)
  });
  const totalsOf = list => ({
    rent: list.reduce((s, c) => s + c.rent, 0), charges: list.reduce((s, c) => s + c.charges, 0),
    received: list.reduce((s, c) => s + c.received, 0),
    owed: list.reduce((s, c) => s + Math.max(0, c.balance), 0), owedCount: list.filter(c => c.balance > 0).length,
    advance: list.reduce((s, c) => s + Math.max(0, -c.balance), 0), count: list.length,
  });
  const collect = openRecs.map(collectRow).sort((a, b) => b.balance - a.balance);
  const stale = staleRecs.map(collectRow).sort((a, b) => b.balance - a.balance);
  // still paying nothing: owes money and no payment for 30+ days (or never)
  const followUp = collect.filter(c => c.balance > 0 && (c.quiet == null || c.quiet > 30));

  return {
    rentRows, rentTotal, prevRentTotal, pieceRows, forecast, due, noDate: noDate.slice(0, 25),
    collect, collectTotals: totalsOf(collect), stale, staleTotals: totalsOf(stale), followUp,
    openCount: openRecs.length, staleCount: staleRecs.length, staleDays: STALE_DAYS, issues: D.issues
  };
}

// Rent value per item for every month since the first receipt (all history)
function history(D) {
  const first = Math.min(...D.blocks.map(b => b.s).concat(D.scaffs.map(c => c.s)));
  if (!Number.isFinite(first)) return { months: [], rows: [], totals: [] };
  const months = [];
  for (let m = monthOfDay(first); m <= monthOfDay(D.today);) {
    months.push(m);
    const [y, mo] = m.split('-').map(Number);
    m = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  }
  const idx = new Map(months.map((m, i) => [m, i]));
  const ranges = months.map(m => { const a = strDay(m + '-01'); const [y, mo] = m.split('-').map(Number); return [a, Math.min(Math.floor(Date.UTC(y, mo, 0) / DAY), D.today)]; });
  const per = new Map();
  const add = (k, i, v) => { if (!v) return; if (!per.has(k)) per.set(k, new Array(months.length).fill(0)); per.get(k)[i] += v; };
  for (const x of D.blocks) {
    const e = x.e == null ? D.today : x.e; if (e < x.s) continue;
    for (let i = idx.get(monthOfDay(x.s)); i < months.length && ranges[i][0] <= e; i++) add(x.key, i, x.rate * x.qty * overlap(x.s, e, ranges[i][0], ranges[i][1]));
  }
  for (const c of D.scaffs) {
    add(SCAFF.key, idx.get(monthOfDay(c.s)), c.P);
    const e = c.e == null ? D.today : c.e, s = c.s + c.N; if (e < s) continue;
    for (let i = idx.get(monthOfDay(s)); i != null && i < months.length && ranges[i][0] <= e; i++) add(SCAFF.key, i, c.A * overlap(s, e, ranges[i][0], ranges[i][1]));
  }
  const rows = [...per].map(([k, v]) => ({ key: k, name: D.nameOf(k), months: v, total: v.reduce((s, x) => s + x, 0) })).sort((a, b) => b.total - a.total);
  const totals = months.map((_, i) => rows.reduce((s, r) => s + r.months[i], 0));
  return { months, rows, totals };
}

// ---------- loading ----------
// Reading every receipt takes several seconds, so the result is kept and refreshed in the
// background: a page only waits when there is nothing yet (first open after a restart).
let cache = null, pending = null;
const FRESH_MS = 60000;
// maxAge: how old it may be before every receipt is read again (it is a lot of reading for a small server)
function load(maxAge = FRESH_MS) {
  if (cache && Date.now() - cache.builtAt < maxAge) return Promise.resolve(cache);
  if (!pending) pending = fetchAll().then(d => { cache = d; return d; }).finally(() => { pending = null; });
  if (cache) { pending.catch(e => console.error('itemCalc refresh failed:', e.message)); return Promise.resolve(cache); }
  return pending;
}
// Item names were linked or unlinked: work it out again on the next visit (the old result is
// still shown while the new one is being built)
const peek = () => cache;   // what is there now, without waiting
function forget() { if (cache) cache.builtAt = 0; }
// Get it ready shortly after the server starts, so the first visitor does not wait
function warm(delayMs) {
  setTimeout(() => load().catch(e => console.error('itemCalc warm-up failed:', e.message)), delayMs || 5000).unref();
}

async function fetchAll() {
  const m = name => require('./' + name);
  const [receipts, generalOuts, returns, farmaOuts, farmaIns, scaffOuts, scaffIns, charges, money, items] = await Promise.all([
    m('reciept').find({}).select('receiptdate receiptChallannumber final dropbox callafter receiptclientname generalitemreceipt farmaitemreceipt scaffoldingitemreceipt moneyreceipt additionalcharges').lean(),
    m('generalout').find({}).select('itemoutname Quantity Dateandtime rent onngoing').lean(),
    m('returnitem').find({}).select('quantity returndateAt mtTick').lean(),
    m('farmaout').find({}).select('-length1farma -length2farma -heightfarma -__v').lean(),
    m('farmain').find({}).select('-comment -receipt -ongoing -length1farma -length2farma -heightfarma -__v').lean(),
    m('scaffoldingout').find({}).select('-onngoing -labourfitting -labourremoving -transportgoing -transportcoming -__v').lean(),
    m('scaffoldingin').find({}).select('-onngoing -comment -labourfitting -labourremoving -transportgoing -transportcoming -__v').lean(),
    m('additionalcharges').find({}).select('additionalchargesCost').lean(),
    m('moneyinandout').find({}).select('inandout amount Dateandtimeinandout receipt transactionType modeofpayment').lean(),
    m('product').find({}).select('itemName totalQuantity rentPrice').lean(),
  ]);
  const clientIds = [...new Set(receipts.map(r => r.receiptclientname).filter(Boolean).map(String))];
  const clients = await m('client').find({ _id: { $in: clientIds } }).select('clientName phone').lean();
  const built = build({ receipts, generalOuts, returns, farmaOuts, farmaIns, scaffOuts, scaffIns, charges, money, items, clients });
  built.money = money;
  return built;
}

// Rent money kept per month: money in of type Rent minus Rent money paid back (advances returned),
// to set beside the rent value
function rentReceivedByMonth(D, months) {
  const idx = new Map(months.map((m, i) => [m, i]));
  const got = new Array(months.length).fill(0), back = new Array(months.length).fill(0);
  for (const m of D.money || []) {
    if (m.transactionType !== 'Rent') continue;
    const d = dayOf(m.Dateandtimeinandout); if (d == null) continue;
    const i = idx.get(monthOfDay(d)); if (i == null) continue;
    if (m.inandout == 1) got[i] += num(m.amount); else back[i] += num(m.amount);
  }
  return { got, back, net: got.map((g, i) => g - back[i]) };
}

module.exports = { load, peek, warm, forget, build, summary, history, rentReceivedByMonth, rentBetween, futureDaily, dayOf, strDay, dayStr };
