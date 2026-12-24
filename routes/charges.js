// Additional charges on a receipt: what the customer pays on top of the rent.
//   transport – a driver's fare. The driver is paid at once (cash / Paytm) or later, many trips together.
//               "own" = our own vehicle: nobody has to be paid.
//               Taken at the site: the fare is the driver's, he keeps it. It is not on the bill and we owe nothing (a
//               DriverTrip with the receipt). When he did not get it, it goes on the bill and we pay him (toBill).
//   labour    – loading, fitting…     item – something sold or lost (goes out of the item list's stock)
//   due       – an old due            other – anything else
// A driver's account is never stored: it is worked out from the fares and the payments, so deleting or
// changing a charge, or a money entry, always leaves it right (accounts below).
const crypto = require('crypto');
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const Charge = require('./additionalcharges');
const DriverTrip = require('./driverTripModel');
const Transport = require('./transport');
const Labour = require('./Labour');
const Money = require('./moneyinandout');
const Item = require('./product');
const ttreceipt = require('./reciept');
const kindsOfTransport = require('./transportKinds');
const { CashCount } = require('./cashModels');
const { addStock } = require('./stockBack');
const { keyOf } = require('./stockCalc');

const KINDS = [
  { key: 'transport', label: 'Transport', icon: 'fa-truck' },
  { key: 'labour', label: 'Labour', icon: 'fa-person-digging' },
  { key: 'item', label: 'Item', icon: 'fa-screwdriver-wrench' },
  { key: 'due', label: 'Old due', icon: 'fa-clock-rotate-left' },
  { key: 'other', label: 'Other', icon: 'fa-ellipsis' },
];
const KEYS = KINDS.map(k => k.key);
const MAX = 1e7;
// What the driver gets of a fare: all of it, or his part when the vehicle is ours
const fareFor = (driver, cost) => (!driver || !driver.ours ? cost : driver.part > 0 ? Math.round(cost / driver.part) : 0);
const DRIVER = 'name ours part worker';
const S = v => String(v == null ? '' : v).trim();
const list = v => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const isId = v => /^[a-f\d]{24}$/i.test(S(v));
const round = n => Math.round(n * 100) / 100;
const num = v => Number(v) || 0;
const amountOf = v => { const t = S(v).replace(/[,₹\s]/g, ''); return /^\d+(\.\d+)?$/.test(t) && Number(t) <= MAX ? round(Number(t)) : NaN; };
const rs = n => (n < 0 ? '−' : '') + '₹' + round(Math.abs(num(n))).toLocaleString('en-IN');
const moneyNow = () => new Date(moment.tz('Asia/Kolkata').format('YYYY-MM-DDTHH:mm:ss') + 'Z');   // India clock time, like every money entry
const onceId = (...parts) => new mongoose.Types.ObjectId(crypto.createHash('sha256').update(parts.map(S).join('|')).digest('hex').slice(0, 24));
const inOne = async work => { const s = await mongoose.startSession(); try { let out; await s.withTransaction(async () => { out = await work(s); }); return out; } finally { await s.endSession(); } };

// Charges written before the kinds existed (or by an old open page): read from the name
const kindFromName = n => (/\b(autos?|ric\w*|rick\w*|tractor|transport|tempo|truck|buggi|bul?ero|bolero)\b/i.test(n) ? 'transport' : /labou?r|fitting|removing|loading/i.test(n) ? 'labour' : /\b(last|old)\b.*\bdue\b/i.test(n) ? 'due' : 'other');

// ---------- reading a form ----------
// One charge from its boxes. Returns null (nothing written), { error } or the charge.
function readOne(f) {
  const name = S(f.name).slice(0, 120), kind = KEYS.includes(S(f.kind)) ? S(f.kind) : S(f.kind) === '' ? kindFromName(name) : '';
  const nothing = !name && !S(f.amount) && !S(f.fare);
  if (nothing) return null;
  const cost = amountOf(f.amount);
  if (!kind) return { error: 'Please choose what the charge is for.' };
  if (!(cost > 0)) return { error: 'Please write the amount' + (name ? ' of "' + name + '"' : '') + ' as a number.' };
  const c = { name: name || { transport: 'Transport due', labour: 'Labour', item: 'Item', due: 'Old due', other: 'Charge' }[kind], cost, kind };
  if (kind === 'transport') {
    const d = S(f.driver);
    if (['got', 'site', 'bill'].includes(S(f.got))) c.got = S(f.got);
    if (d === 'own') return Object.assign(c, { own: true, pay: '' });
    c.driver = isId(d) ? d : undefined;                       // 'other' or empty = the driver is not written
    c.fare = S(f.fare) === '' ? null : amountOf(f.fare);     // empty: the usual part of this driver
    if (c.fare !== null && !(c.fare >= 0)) return { error: 'Please write what the driver gets as a number.' };
    c.pay = c.got !== 'site' && ['cash', 'paytm'].includes(S(f.pay)) ? S(f.pay) : '';
  }
  if (kind === 'item' && S(f.qty) !== '') {
    c.qty = amountOf(f.qty);
    if (!(c.qty > 0)) return { error: 'Please write how many pieces as a number.' };
  }
  return c;
}
// All charges of a form (the boxes come as lists of the same length)
function read(body) {
  const col = n => list(body[n]), names = col('Additionalchargesname[]'), amounts = col('AdditionalchargesAmount[]');
  const kind = col('chargeKind[]'), driver = col('chargeDriver[]'), fare = col('chargeFare[]'), pay = col('chargePay[]'), qty = col('chargeQty[]'), got = col('chargeGot[]');
  const rows = [], errors = [];
  for (let i = 0; i < Math.max(names.length, amounts.length); i++) {
    const c = readOne({ name: names[i], amount: amounts[i], kind: kind[i], driver: driver[i], fare: fare[i], pay: pay[i], qty: qty[i], got: got[i] });
    if (c && c.error) errors.push(c.error); else if (c) rows.push(c);
  }
  return { rows, error: errors[0] || '' };
}

// A fare the driver takes from the customer and keeps
const atSite = c => c.kind === 'transport' && c.got === 'site' && !c.own;

// ---------- parts ----------
const payText = (driver, number) => (driver ? driver.name : 'Driver') + ' · Fare' + (number ? ' ' + number : '');
async function moneyOut({ driver, amount, mode, number, charge, user, id }, session) {
  const [m] = await Money.create([{ ...(id ? { _id: id } : {}), inandout: 0, amount, modeofpayment: mode, transactionType: 'Other', Dateandtimeinandout: moneyNow(),
    comment: payText(driver, number), driver: driver ? driver._id : undefined, charge, by: user._id,
    ...(driver && driver.worker ? { labour: driver.worker, labourKind: 'salary' } : {}) }], { session });
  return m;
}
// The item in the list this charge is about: only when it is clear which one
async function itemFor(name) {
  const k = keyOf(name); if (!k) return null;
  const hit = (await Item.find({}).select('itemName').lean()).filter(i => keyOf(i.itemName) === k);
  return hit.length === 1 ? hit[0] : null;
}
const stockName = c => S(c.name).replace(/\s*[x×=-]\s*\d+(\.\d+)?$/i, '');
// Cash that was counted (or handed back at closing) after this payment must not change any more
const settled = async (m, session) => m.modeofpayment === 'cash' && m.by && !!(await CashCount.findOne({ person: m.by, createdAt: { $gte: m.enteredAt || m._id.getTimestamp() } }).session(session).select('_id').lean());

// Saves the charges of one form together with the money given to drivers.
//   key: new each time a page is opened, so a second press saves nothing twice
async function add(receipt, rows, user, { key, session, push = true } = {}) {
  const work = async s => {
    const ids = [];
    for (let i = 0; i < rows.length; i++) {
      const c = rows[i], _id = key ? onceId('charge', key, receipt._id, i) : new mongoose.Types.ObjectId();
      const driver = c.driver ? await Transport.findById(c.driver).select(DRIVER).session(s).lean() : null;
      if (c.kind === 'transport' && !c.own && c.fare == null) c.fare = fareFor(driver, c.cost);
      if (atSite(c)) { await DriverTrip.create([{ _id, receipt: receipt._id, driver: driver ? driver._id : undefined, name: c.name, cost: c.cost, amount: c.fare, collected: true, by: user._id, ...(c.at ? { createdAt: c.at } : {}) }], { session: s }); continue; }
      const item = c.kind === 'item' && c.qty ? await itemFor(stockName(c)) : null;
      await Charge.create([{ _id, additionalchargesName: c.name, additionalchargesCost: c.cost, recieptt: receipt._id, kind: c.kind,
        own: c.own || undefined, driver: driver ? driver._id : undefined, fare: c.kind === 'transport' && !c.own ? c.fare : undefined,
        got: c.got, qty: c.qty, item: item ? item._id : undefined, by: user._id, addedAt: c.at || new Date() }], { session: s });
      if (item) await addStock({ _id: item._id }, -c.qty, s);
      if (c.pay && c.fare > 0) await moneyOut({ driver, amount: c.fare, mode: c.pay, number: receipt.receiptChallannumber, charge: _id, user }, s);
      if (push) await ttreceipt.updateOne({ _id: receipt._id }, { $push: { additionalcharges: _id } }, { session: s });
      ids.push(_id);
    }
    return ids;
  };
  return session ? work(session) : inOne(work);
}

// A charge is changed: its stock, and the payment made with it, follow. Returns a sentence when the payment could not.
async function change(id, c) {
  return inOne(async s => {
    const old = await Charge.findById(id).session(s).lean(); if (!old) return null;
    const driver = c.driver ? await Transport.findById(c.driver).select(DRIVER).session(s).lean() : null;
    if (c.kind === 'transport' && !c.own && c.fare == null) c.fare = fareFor(driver, c.cost);
    const item = c.kind === 'item' && c.qty ? await itemFor(stockName(c)) : null;
    if (old.item && old.qty) await addStock({ _id: old.item }, old.qty, s);
    if (item) await addStock({ _id: item._id }, -c.qty, s);
    const fare = c.kind === 'transport' && !c.own ? c.fare : undefined, set = { additionalchargesName: c.name, additionalchargesCost: c.cost, kind: c.kind }, unset = {};
    Object.entries({ own: c.own || undefined, driver: driver ? driver._id : undefined, fare, got: c.kind === 'transport' ? c.got || old.got : undefined, qty: c.qty, item: item ? item._id : undefined }).forEach(([k, v]) => { if (v === undefined) unset[k] = 1; else set[k] = v; });
    await Charge.updateOne({ _id: id }, { $set: set, $unset: unset }, { session: s });
    let note = '';
    for (const m of await Money.find({ charge: id }).session(s).lean()) {
      const r = await ttreceipt.findById(old.recieptt).select('receiptChallannumber').session(s).lean(), locked = await settled(m, s);
      const to = { comment: payText(driver, r && r.receiptChallannumber) }, off = {};
      if (driver) to.driver = driver._id; else off.driver = 1;
      if (driver && driver.worker) Object.assign(to, { labour: driver.worker, labourKind: 'salary' }); else Object.assign(off, { labour: 1, labourKind: 1 });
      if (fare === undefined || fare === 0) {   // no driver to pay any more
        if (!locked) { await Money.deleteOne({ _id: m._id }, { session: s }); note = 'The ' + rs(m.amount) + ' payment to the driver was removed too.'; continue; }
        note = 'The ' + rs(m.amount) + ' paid to the driver stays, because that cash was already counted.';
      } else if (num(m.amount) === num(old.fare) && num(m.amount) !== fare) {
        if (locked) note = 'The ' + rs(m.amount) + ' paid to the driver stays, because that cash was already counted. The difference is in the driver\'s account.';
        else { to.amount = fare; note = 'The payment to the driver is now ' + rs(fare) + ' too.'; }
      }
      await Money.updateOne({ _id: m._id }, { $set: to, ...(Object.keys(off).length ? { $unset: off } : {}) }, { session: s });
    }
    return { old, note };
  });
}

// A charge is deleted: its pieces go back in stock; money given to the driver with it is removed too,
// except cash already counted (that stays in the driver's account as a payment).
async function remove(id, session) {
  const work = async s => {
    const c = await Charge.findById(id).session(s).lean(); if (!c) return null;
    if (c.item && c.qty) await addStock({ _id: c.item }, c.qty, s);
    let gone = 0, kept = 0;
    for (const m of await Money.find({ charge: id }).session(s).lean()) {
      if (await settled(m, s)) { await Money.updateOne({ _id: m._id }, { $unset: { charge: 1 } }, { session: s }); kept += num(m.amount); }
      else { await Money.deleteOne({ _id: m._id }, { session: s }); gone += num(m.amount); }
    }
    await Charge.deleteOne({ _id: id }, { session: s });
    await ttreceipt.updateOne({ _id: c.recieptt }, { $pull: { additionalcharges: c._id } }, { session: s });
    return { charge: c, gone, kept };
  };
  return session ? work(session) : inOne(work);
}

// The driver did not get his fare at the site: it goes on the bill, and he is paid now or later
const toBill = (id, pay, user) => inOne(async s => {
  const t = await DriverTrip.findOneAndDelete({ _id: id, receipt: { $ne: null } }, { session: s }).lean(); if (!t) return null;
  const receipt = await ttreceipt.findById(t.receipt).select('receiptChallannumber').session(s).lean(); if (!receipt) throw new Error('no receipt');
  await add(receipt, [{ kind: 'transport', got: 'bill', name: t.name || 'Transport due', cost: t.cost, fare: t.amount, driver: t.driver || undefined, pay, at: t.createdAt }], user, { session: s });
  return t;
});
// A fare on the bill is changed to "taken at the site": it comes off the bill
const toSite = (id, c, user) => inOne(async s => {
  const done = await remove(id, s); if (!done) return null;
  await add({ _id: done.charge.recieptt }, [{ ...c, at: done.charge.addedAt }], user, { session: s });
  return { note: 'It is not on the bill any more.' + (done.gone ? ' The ' + rs(done.gone) + ' payment to the driver was removed too.' : '') + (done.kept ? ' The ' + rs(done.kept) + ' paid to the driver stays, because that cash was already counted.' : '') };
});

// ---------- drivers' accounts ----------
// Money given with a trip settles that trip; other payments settle the oldest trips first.
// balance > 0 = we have to give the driver this much; < 0 = the driver has taken more.
function settle(fares, pays) {
  const byTrip = new Map(); let pool = 0;
  const known = new Set(fares.map(f => f.id));
  pays.forEach(p => { if (p.trip && known.has(p.trip)) byTrip.set(p.trip, (byTrip.get(p.trip) || 0) + p.amount); else pool += p.amount; });
  fares.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).forEach(f => { f.left = round(f.amount - (byTrip.get(f.id) || 0)); if (f.left < 0) { pool -= f.left; f.left = 0; } });
  fares.forEach(f => { const use = Math.min(f.left, Math.max(0, pool)); f.left = round(f.left - use); pool = round(pool - use); });
  return round(fares.reduce((s, f) => s + f.left, 0) - pool);
}
// Money given to drivers who are also workers: paid on the Labour page, or typed with their name in Money in/out
async function workerPays(drivers) {
  const linked = drivers.filter(d => d.worker && d.workerSince); if (!linked.length) return [];
  const { namesOf, nameRx } = require('./labourRoutes');
  const workers = await Labour.find({}).select('name aka').lean(), out = [];
  for (const d of linked) {
    const w = workers.find(x => S(x._id) === S(d.worker)); if (!w) continue;
    const rows = await Money.find({ inandout: 0, enteredAt: { $gte: d.workerSince }, driver: null, vehicle: null, $or: [{ labour: w._id }, { labour: null, receipt: null, comment: nameRx(namesOf(w, workers)), transactionType: { $nin: ['Rent', 'Business Sale', 'Material Buy'] } }] })
      .select('inandout amount modeofpayment comment by enteredAt labour').lean();
    rows.filter(m => m.labour || !/\bTT\//i.test(m.comment || '')).forEach(m => out.push({ ...m, driver: d._id, charge: null }));
  }
  return out;
}
// id → { fares, pays, balance }. Without ids: every driver.
async function accounts(ids) {
  const only = ids ? { $in: ids } : { $ne: null };
  const [charges, trips, given, drivers] = await Promise.all([
    Charge.find({ driver: only, own: { $ne: true } }).lean(),
    DriverTrip.find({ driver: only }).lean(),
    Money.find({ driver: only }).select('driver charge inandout amount modeofpayment comment by enteredAt').lean(),
    Transport.find(ids ? { _id: { $in: ids } } : {}).select('worker workerSince').lean(),
  ]);
  const money = given.concat(await workerPays(drivers));
  const receipts = new Map((await ttreceipt.find({ _id: { $in: charges.map(c => c.recieptt).concat(trips.map(t => t.receipt)).filter(Boolean) } }).select('receiptChallannumber receiptclientname').populate('receiptclientname', 'clientName').lean()).map(r => [S(r._id), r]));
  const out = new Map(), of = id => { const k = S(id); if (!out.has(k)) out.set(k, { fares: [], pays: [], balance: 0 }); return out.get(k); };
  (ids || []).forEach(of);
  const receiptFor = id => { const r = receipts.get(S(id)); return r ? { id: S(r._id), number: r.receiptChallannumber, name: (r.receiptclientname || {}).clientName || '' } : null; };
  charges.forEach(c => { of(c.driver).fares.push({ id: S(c._id), at: +new Date(c.addedAt || c._id.getTimestamp()), amount: num(c.fare), cost: num(c.additionalchargesCost), what: c.additionalchargesName, by: S(c.by), receipt: receiptFor(c.recieptt) }); });
  trips.forEach(t => {
    const at = +new Date(t.createdAt), what = t.name || t.note || (t.cost ? 'Trip' : 'Not on a bill'), receipt = receiptFor(t.receipt);
    of(t.driver).fares.push({ id: S(t._id), trip: true, at, amount: num(t.amount), cost: num(t.cost), what, by: S(t.by), receipt, site: !!t.receipt });
    if (t.collected) of(t.driver).pays.push({ id: S(t._id), trip: S(t._id), collected: true, at, amount: num(t.cost), mode: 'cash', what: 'Customer paid the driver · ' + what, by: S(t.by), receipt });
  });
  money.forEach(m => of(m.driver).pays.push({ id: S(m._id), trip: S(m.charge), at: +new Date(m.enteredAt || m._id.getTimestamp()), amount: (m.inandout === 1 ? -1 : 1) * num(m.amount), mode: m.modeofpayment, what: m.comment, by: S(m.by) }));
  out.forEach(a => { a.balance = settle(a.fares, a.pays); });
  return out;
}
// Fares whose driver is not written and that were not paid either
async function unnamed() {
  const cs = await Charge.find({ kind: 'transport', own: { $ne: true }, driver: null, fare: { $gt: 0 } }).populate({ path: 'recieptt', model: 'ttreceipt', select: 'receiptChallannumber receiptclientname', populate: { path: 'receiptclientname', select: 'clientName' } }).lean();
  const paid = new Set((await Money.find({ charge: { $in: cs.map(c => c._id) } }).select('charge').lean()).map(m => S(m.charge)));
  return cs.filter(c => !paid.has(S(c._id)));
}
const used = async id => !!(await Charge.findOne({ driver: id }).select('_id').lean()) || !!(await DriverTrip.findOne({ driver: id }).select('_id').lean()) || !!(await Money.findOne({ driver: id }).select('_id').lean());

// Our own vehicle in one month: fares, the driver's part, petrol and service, and what is left for us
async function vehicleMonth(id, ym, account) {
  const a = moment.tz(ym + '-01', 'YYYY-MM-DD', 'Asia/Kolkata'), from = +a, to = +a.clone().add(1, 'month');
  const trips = account.fares.filter(f => f.at >= from && f.at < to && f.cost > 0), sum = (l, k) => round(l.reduce((s, x) => s + num(x[k]), 0));
  const costs = (await Money.find({ vehicle: id, enteredAt: { $gte: new Date(from), $lt: new Date(to) } }).select('amount inandout modeofpayment comment by enteredAt').sort({ enteredAt: -1 }).lean()).map(m => ({ id: S(m._id), amount: (m.inandout === 1 ? -1 : 1) * num(m.amount), mode: m.modeofpayment, what: S(m.comment).split(' · ').slice(1).join(' · ') || S(m.comment), by: S(m.by), at: +new Date(m.enteredAt) }));
  const fares = sum(trips, 'cost'), part = sum(trips, 'amount'), spent = sum(costs, 'amount');
  return { ym, text: a.format('MMMM YYYY'), prev: a.clone().subtract(1, 'month').format('YYYY-MM'), next: a.clone().add(1, 'month').format('YYYY-MM'), trips: trips.length, fares, part, spent, costs, left: round(fares - part - spent) };
}

// What the charge rows of a page need (public/javascripts/charge-rows.js)
async function forPage() {
  const [drivers, items] = await Promise.all([Transport.find({}).lean(), Item.find({}).select('itemName').lean()]);
  return {
    kinds: KINDS, transports: kindsOfTransport.LIST, today: moment.tz('Asia/Kolkata').format('DD/MM'),
    drivers: drivers.map(t => ({ id: S(t._id), name: S(t.name), kind: kindsOfTransport.kindOf(t), info: kindsOfTransport.infoOf(t), ours: !!t.ours, part: t.ours ? num(t.part) : 1 })).sort((a, b) => a.name.localeCompare(b.name)),
    items: [...new Set(items.map(i => S(i.itemName)))].filter(Boolean).sort(),
  };
}
const forScript = o => JSON.stringify(o).replace(/</g, '\\u003c');

module.exports = { atSite, toBill, toSite, fareFor, vehicleMonth, moneyNow, KINDS, read, readOne, add, change, remove, settle, accounts, unnamed, used, forPage, forScript, moneyOut, amountOf, onceId, kindFromName, rs };
