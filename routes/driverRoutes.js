// ======================================================================
//  Additional charges of a receipt (/editadditionalcharges/:id) and what drivers have to get
//  (/drivers, /drivers/:id). The rules are in routes/charges.js.
// ======================================================================
const express = require('express');
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const C = require('./charges');
const Charge = require('./additionalcharges');
const DriverTrip = require('./driverTripModel');
const Transport = require('./transport');
const Money = require('./moneyinandout');
const ttreceipt = require('./reciept');
const userModel = require('./users');
const Labour = require('./Labour');
const kinds = require('./transportKinds');
require('./client');

const router = express.Router();
const TZ = 'Asia/Kolkata';
const S = v => String(v == null ? '' : v).trim();
const isId = v => /^[a-f\d]{24}$/i.test(S(v));
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
const text = (v, max) => S(v).replace(/\s+/g, ' ').slice(0, max);
const go = (res, to, msg, bad) => { if (bad) res.locals.skipDaybook = true; res.redirect(to + '?' + (bad ? 'bad=' : 'ok=') + encodeURIComponent(msg)); };
const safe = fn => (req, res) => Promise.resolve(fn(req, res)).catch(e => { console.error('charges', req.path, e); if (!res.headersSent) go(res, /^\/drivers/.test(req.path) ? '/drivers' : S(req.body && req.body.receipt) && isId(req.body.receipt) ? '/editadditionalcharges/' + req.body.receipt : '/drivers', 'Could not save. Please try again.', true); });
const again = e => !!e && e.code === 11000;
const label = r => (r ? r.receiptChallannumber + (r.receiptclientname && r.receiptclientname.clientName ? ' (' + r.receiptclientname.clientName + ')' : '') : '');
const modeOf = v => (S(v) === 'paytm' ? 'paytm' : S(v) === 'cash' ? 'cash' : '');
const modeName = m => (m === 'paytm' ? 'Paytm' : 'cash');
const when = d => moment(d).tz(TZ).format('D MMM, h:mm a');
const pageOf = req => ({ ok: text(req.query.ok, 200), bad: text(req.query.bad, 200) });
const names = async () => new Map((await userModel.find({}).select('fullname username').lean()).map(u => [S(u._id), S(u.fullname) || S(u.username)]));

// ---------- charges of one receipt ----------
router.get('/editadditionalcharges/:id', isLoggedIn, safe(async (req, res) => {
  const receipt = isId(req.params.id) && await ttreceipt.findById(req.params.id).select('receiptChallannumber receiptclientname transportinfo additionalcharges final').populate('receiptclientname', 'clientName').lean();
  if (!receipt) return res.status(404).send('Receipt not found');
  const charges = await Charge.find({ _id: { $in: receipt.additionalcharges || [] } }).lean();
  const site = await DriverTrip.find({ receipt: receipt._id }).sort({ createdAt: 1 }).lean();
  const [accounts, page, who, paid] = await Promise.all([C.accounts([...new Set(charges.filter(c => c.driver).map(c => S(c.driver)))]), C.forPage(), names(), Money.find({ charge: { $in: charges.map(c => c._id) } }).select('charge amount modeofpayment').lean()]);
  const driverName = new Map(page.drivers.map(d => [d.id, d.name])), left = new Map([...accounts.values()].flatMap(a => a.fares.map(f => [f.id, f.left])));
  res.render('editadditionalcharges', {
    receipt, label: label(receipt), page, forScript: C.forScript, KINDS: C.KINDS, rs: C.rs, pageKey: new mongoose.Types.ObjectId(), ...pageOf(req),
    site: site.map(t => ({ id: S(t._id), name: t.name || 'Transport', cost: Number(t.cost) || 0, keeps: Number(t.amount) || 0, driverName: driverName.get(S(t.driver)) || '', by: who.get(S(t.by)) || '', at: when(t.createdAt) })),
    rows: charges.map(c => {
      const id = S(c._id), here = paid.filter(m => S(m.charge) === id), kind = c.kind || C.kindFromName(c.additionalchargesName || '');
      const fare = c.kind === 'transport' && !c.own ? Number(c.fare) || 0 : 0, due = c.driver ? left.get(id) || 0 : fare && !here.length ? fare : 0;
      return { id, name: c.additionalchargesName || '', cost: Number(c.additionalchargesCost) || 0, kind, old: !c.kind, own: !!c.own, got: S(c.got), driver: S(c.driver), driverName: driverName.get(S(c.driver)) || '', fare, due,
        paid: here.reduce((s, m) => s + (Number(m.amount) || 0), 0), mode: here.length ? modeName(here[0].modeofpayment) : '', qty: c.qty || '', stock: !!c.item, by: who.get(S(c.by)) || '', at: when(c.addedAt || c._id.getTimestamp()) };
    }),
  });
}));

router.post('/updateadditionalcharges/:id', isLoggedIn, safe(async (req, res) => {
  const back = '/editadditionalcharges/' + req.params.id;
  const receipt = isId(req.params.id) && await ttreceipt.findById(req.params.id).select('receiptChallannumber receiptclientname').populate('receiptclientname', 'clientName').lean();
  if (!receipt) return res.status(404).send('Receipt not found');
  const { rows, error } = C.read(req.body);
  if (error) return go(res, back, error, true);
  if (!rows.length) return go(res, back, 'Nothing was written.', true);
  try { await C.add(receipt, rows, req.user, { key: isId(req.body.key) ? req.body.key : '' }); } catch (e) { if (again(e)) return go(res, back, 'This was already saved a moment ago.', true); throw e; }
  const driver = new Map((await Transport.find({ _id: { $in: rows.map(r => r.driver).filter(Boolean) } }).select('name').lean()).map(t => [S(t._id), t.name]));
  res.locals.daybookCtx = label(receipt) + ' · ' + rows.map(r => r.name + ' ' + C.rs(r.cost) + (r.kind !== 'transport' ? '' : r.own ? ' (own vehicle)' : C.atSite(r) ? ' (' + (driver.get(S(r.driver)) || 'driver') + ' takes it at the site, not on the bill)' : ' (' + (driver.get(S(r.driver)) || 'driver') + ' ' + (r.pay && r.fare > 0 ? 'paid ' : 'to get ') + C.rs(r.fare) + (r.pay && r.fare > 0 ? ' ' + modeName(r.pay) : '') + ')')).join(', ');
  go(res, back, 'Saved.' + rows.filter(r => r.pay && r.fare > 0).map(r => ' ' + C.rs(r.fare) + ' given to ' + (driver.get(S(r.driver)) || 'the driver') + ' by ' + modeName(r.pay) + ' is in money out.').join('') + rows.filter(C.atSite).map(r => ' ' + (driver.get(S(r.driver)) || 'The driver') + ' takes ' + C.rs(r.cost) + ' at the site; it is not on the bill.').join(''));
}));

// A fare the driver was to take at the site: he did not get it (goes on the bill, we pay him), or it was a mistake
router.post('/sitefare/:id/:what', isLoggedIn, safe(async (req, res) => {
  const t = isId(req.params.id) && await DriverTrip.findOne({ _id: req.params.id, receipt: { $ne: null } }).lean(), what = req.params.what;
  if (!t || !['bill', 'delete'].includes(what)) return go(res, isId(req.body.receipt) ? '/editadditionalcharges/' + req.body.receipt : '/drivers', 'This fare is not there any more.', true);
  const back = req.body.back === 'driver' && t.driver ? '/drivers/' + t.driver : '/editadditionalcharges/' + t.receipt, pay = modeOf(req.body.pay);
  const driver = t.driver && await Transport.findById(t.driver).select('name').lean(), who = driver ? driver.name : 'the driver';
  if (what === 'delete') await DriverTrip.deleteOne({ _id: t._id });
  else if (!(await C.toBill(t._id, pay, req.user))) return go(res, back, 'This was already saved a moment ago.', true);
  res.locals.daybookCtx = label(await receiptOf({ recieptt: t.receipt })) + ' · ' + (t.name || 'Transport') + ' ' + C.rs(t.cost) + ' · ' + who + (what === 'bill' && pay ? ' paid ' + C.rs(t.amount) + ' ' + modeName(pay) : '');
  go(res, back, what === 'delete' ? 'Deleted.' : C.rs(t.cost) + ' is on the bill now. ' + (!(t.amount > 0) ? '' : pay ? C.rs(t.amount) + ' given to ' + who + ' by ' + modeName(pay) + ' is in money out.' : C.rs(t.amount) + ' is added to what we have to give ' + who + '.'));
}));

const receiptOf = c => ttreceipt.findById(c.recieptt).select('receiptChallannumber receiptclientname').populate('receiptclientname', 'clientName').lean();
router.post('/charge/:id', isLoggedIn, safe(async (req, res) => {
  const old = isId(req.params.id) && await Charge.findById(req.params.id).lean();
  if (!old) return go(res, '/drivers', 'This charge is not there any more.', true);
  const back = '/editadditionalcharges/' + old.recieptt, { rows, error } = C.read(req.body);
  if (error || rows.length !== 1) return go(res, back, error || 'Nothing was written.', true);
  // A charge from before drivers' accounts: only its name and amount, so nobody's account changes
  const done = old.kind && C.atSite(rows[0]) ? await C.toSite(old._id, rows[0], req.user) : old.kind ? await C.change(old._id, rows[0]) : (await Charge.updateOne({ _id: old._id }, { $set: { additionalchargesName: rows[0].name, additionalchargesCost: rows[0].cost } })).matchedCount && { note: '' };
  if (!done) return go(res, back, 'This charge is not there any more.', true);
  res.locals.daybookCtx = label(await receiptOf(old)) + ' · ' + old.additionalchargesName + ' ' + C.rs(old.additionalchargesCost) + ' → ' + rows[0].name + ' ' + C.rs(rows[0].cost);
  go(res, back, 'Saved. ' + done.note);
}));

router.post('/charge/:id/delete', isLoggedIn, safe(async (req, res) => {
  const old = isId(req.params.id) && await Charge.findById(req.params.id).lean();
  const done = old && await C.remove(old._id);
  if (!done) return go(res, '/drivers', 'This charge is not there any more.', true);
  res.locals.daybookCtx = label(await receiptOf(old)) + ' · ' + old.additionalchargesName + ' ' + C.rs(old.additionalchargesCost) + (done.gone ? ' (and ' + C.rs(done.gone) + ' paid to the driver)' : '');
  go(res, '/editadditionalcharges/' + old.recieptt, 'Deleted.' + (done.gone ? ' The ' + C.rs(done.gone) + ' payment to the driver was removed too.' : '') + (done.kept ? ' The ' + C.rs(done.kept) + ' paid to the driver stays, because that cash was already counted.' : ''));
}));

// Who drove, for a fare without a name
router.post('/charge/:id/driver', isLoggedIn, safe(async (req, res) => {
  const c = isId(req.params.id) && await Charge.findOne({ _id: req.params.id, kind: 'transport' }).lean(), d = S(req.body.driver);
  const driver = isId(d) && await Transport.findById(d).select('name').lean();
  if (!c || !(driver || d === 'own')) return go(res, '/drivers', 'Please choose the driver.', true);
  await C.change(c._id, { name: c.additionalchargesName, cost: c.additionalchargesCost, kind: 'transport', own: d === 'own', driver: driver ? d : undefined, fare: Number(c.fare) === Number(c.additionalchargesCost) ? null : Number(c.fare) || 0 });
  res.locals.daybookCtx = label(await receiptOf(c)) + ' · ' + c.additionalchargesName + ' → ' + (driver ? driver.name : 'our own vehicle');
  go(res, '/drivers', 'Saved.');
}));

// ---------- all drivers ----------
router.get('/drivers', isLoggedIn, safe(async (req, res) => {
  const [all, accounts, unnamed, page] = await Promise.all([Transport.find({}).lean(), C.accounts(), C.unnamed(), C.forPage()]);
  const rows = all.map(t => { const a = accounts.get(S(t._id)) || { fares: [], pays: [], balance: 0 }; const last = a.fares.concat(a.pays).reduce((m, x) => Math.max(m, x.at), 0); return { id: S(t._id), ours: !!t.ours, name: t.name, phone: S(t.phoneNumber), kind: kinds.LIST.find(k => k.key === kinds.kindOf(t)), balance: a.balance, open: a.fares.filter(f => f.left > 0).length, last, lastText: last ? when(last) : '' }; })
    .sort((a, b) => b.balance - a.balance || b.last - a.last || a.name.localeCompare(b.name));
  res.render('drivers', { rows, rs: C.rs, page, pageKey: new mongoose.Types.ObjectId(), ...pageOf(req), total: rows.reduce((s, r) => s + Math.max(0, r.balance), 0),
    unnamed: unnamed.map(c => ({ id: S(c._id), name: c.additionalchargesName, fare: c.fare, receipt: label(c.recieptt), receiptId: c.recieptt ? S(c.recieptt._id) : '', at: when(c.addedAt || c._id.getTimestamp()) })) });
}));

// ---------- one driver ----------
router.get('/drivers/:id', isLoggedIn, safe(async (req, res) => {
  const t = isId(req.params.id) && await Transport.findById(req.params.id).lean();
  if (!t) return go(res, '/drivers', 'Driver not found.', true);
  const [a, who] = [(await C.accounts([S(t._id)])).get(S(t._id)), await names()], me = S(req.user._id);
  const lines = a.fares.map(f => ({ ...f, sign: 1 })).concat(a.pays.map(p => ({ ...p, sign: -1 }))).sort((x, y) => x.at - y.at || y.sign - x.sign);
  let run = 0; lines.forEach(l => { run = Math.round((run + l.sign * l.amount) * 100) / 100; l.run = run; l.when = when(l.at); l.byName = who.get(l.by) || ''; l.mine = l.by === me; });
  const thisMonth = moment.tz(TZ).format('YYYY-MM'), ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(S(req.query.month)) ? req.query.month : thisMonth;
  const month = t.ours ? await C.vehicleMonth(t._id, ym, a) : null;
  if (month) month.costs.forEach(c => { c.when = when(c.at); c.byName = who.get(c.by) || ''; });
  const workers = (await Labour.find({ payType: 'work', active: { $ne: false } }).select('name').lean()).map(w => ({ id: S(w._id), name: w.name })).sort((x, y) => x.name.localeCompare(y.name));
  res.render('driver', { t, month, thisMonth, workers, fareFor: C.fareFor, id: S(t._id), kind: kinds.LIST.find(k => k.key === kinds.kindOf(t)), balance: a.balance, open: a.fares.filter(f => f.left > 0).length, lines: lines.reverse().slice(0, 300), more: Math.max(0, lines.length - 300), rs: C.rs, pageKey: new mongoose.Types.ObjectId(), ...pageOf(req) });
}));

router.post('/drivers/:id/pay', isLoggedIn, safe(async (req, res) => {
  const t = isId(req.params.id) && await Transport.findById(req.params.id).select('name worker').lean(), back = req.body.back === 'list' ? '/drivers' : '/drivers/' + req.params.id;
  if (!t) return go(res, '/drivers', 'Driver not found.', true);
  const amount = C.amountOf(req.body.amount), mode = modeOf(req.body.mode), took = req.body.way === 'in';   // in: the driver gives us money (our part of fares he was paid)
  if (!(amount > 0) || !mode) return go(res, back, 'Please write the amount and choose cash or Paytm.', true);
  const id = isId(req.body.key) ? C.onceId('driverpay', req.body.key, t._id) : undefined;
  try {
    if (took) await Money.create({ ...(id ? { _id: id } : {}), inandout: 1, amount, modeofpayment: mode, transactionType: 'Other', Dateandtimeinandout: C.moneyNow(), comment: t.name + ' · Our part of fares', driver: t._id, by: req.user._id });
    else await C.moneyOut({ driver: t, amount, mode, user: req.user, id }); } catch (e) { if (again(e)) return go(res, back, 'This payment was already saved a moment ago.', true); throw e; }
  const b = (await C.accounts([S(t._id)])).get(S(t._id)).balance, now = b > 0 ? C.rs(b) + ' still to give' : b < 0 ? C.rs(-b) + ' extra with the driver' : 'nothing left to give';
  res.locals.daybookCtx = t.name + ' · ' + (took ? 'gave us ' : '') + C.rs(amount) + ' ' + modeName(mode) + ' · ' + now;
  go(res, back, C.rs(amount) + (took ? ' taken from ' : ' given to ') + t.name + ' by ' + modeName(mode) + ': ' + now + '.');
}));

// Whose vehicle it is, the driver's part of a fare, and his name on the Labour page
router.post('/drivers/:id/terms', isLoggedIn, safe(async (req, res) => {
  const t = isId(req.params.id) && await Transport.findById(req.params.id).lean(), back = '/drivers/' + req.params.id, part = S(req.body.part);
  if (!t) return go(res, '/drivers', 'Driver not found.', true);
  if (!/^(1|2|3|4|0)$/.test(part)) return go(res, back, 'Please choose what the driver gets.', true);
  const w = isId(req.body.worker) ? await Labour.findOne({ _id: req.body.worker, payType: 'work' }).select('name').lean() : null;
  if (w && await Transport.findOne({ worker: w._id, _id: { $ne: t._id } }).select('_id').lean()) return go(res, back, w.name + ' is already linked to another driver.', true);
  const set = part === '1' ? {} : { ours: true, part: Number(part) }, unset = part === '1' ? { ours: 1, part: 1 } : {};
  if (w) { set.worker = w._id; if (S(t.worker) !== S(w._id)) set.workerSince = new Date(); } else Object.assign(unset, { worker: 1, workerSince: 1 });
  await Transport.updateOne({ _id: t._id }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  res.locals.daybookCtx = t.name + ' · ' + (part === '1' ? 'gets the whole fare' : 'our vehicle, driver gets ' + ({ 2: 'half', 3: '1/3', 4: '1/4', 0: 'no part' })[part]) + (w ? ' · worker ' + w.name : '');
  go(res, back, 'Saved. New fares use this; older ones stay as they are.');
}));

// Petrol, service… of our own vehicle
router.post('/drivers/:id/expense', isLoggedIn, safe(async (req, res) => {
  const t = isId(req.params.id) && await Transport.findById(req.params.id).select('name ours').lean(), back = '/drivers/' + req.params.id;
  if (!t || !t.ours) return go(res, t ? back : '/drivers', 'This is not our vehicle.', true);
  const amount = C.amountOf(req.body.amount), mode = modeOf(req.body.mode), what = ['Petrol', 'Diesel', 'Service', 'Repair', 'Other'].includes(req.body.what) ? req.body.what : 'Other', note = text(req.body.note, 120);
  if (!(amount > 0) || !mode) return go(res, back, 'Please write the amount and choose cash or Paytm.', true);
  try { await Money.create({ ...(isId(req.body.key) ? { _id: C.onceId('vehicle', req.body.key, t._id) } : {}), inandout: 0, amount, modeofpayment: mode, transactionType: 'Other', Dateandtimeinandout: C.moneyNow(), comment: t.name + ' · ' + what + (note ? ' · ' + note : ''), vehicle: t._id, by: req.user._id }); } catch (e) { if (again(e)) return go(res, back, 'This was already saved a moment ago.', true); throw e; }
  res.locals.daybookCtx = t.name + ' · ' + what + ' ' + C.rs(amount) + ' ' + modeName(mode) + (note ? ' · ' + note : '');
  go(res, back, what + ' ' + C.rs(amount) + ' saved in money out.');
}));

// An old balance, or a trip that is not on a customer's bill
router.post('/drivers/:id/trip', isLoggedIn, safe(async (req, res) => {
  const t = isId(req.params.id) && await Transport.findById(req.params.id).select('name ours part').lean(), back = '/drivers/' + req.params.id;
  if (!t) return go(res, '/drivers', 'Driver not found.', true);
  const written = C.amountOf(req.body.amount), note = text(req.body.note, 200), what = t.ours ? S(req.body.what) : 'old';   // collected: the customer paid the driver the whole fare · old: old balance
  if (!(written > 0) || !['collected', 'old'].includes(what)) return go(res, back, 'Please write the amount as a number.', true);
  const amount = what === 'old' ? written : C.fareFor(t, written), more = what === 'old' ? {} : { cost: written, collected: true };
  try { await DriverTrip.create({ ...(isId(req.body.key) ? { _id: C.onceId('drivertrip', req.body.key, t._id) } : {}), driver: t._id, amount, ...more, note, by: req.user._id }); } catch (e) { if (again(e)) return go(res, back, 'This was already saved a moment ago.', true); throw e; }
  res.locals.daybookCtx = t.name + ' · ' + (more.cost ? 'trip ' + C.rs(more.cost) + ' paid to the driver, his part ' : '') + C.rs(amount) + (note ? ' · ' + note : '');
  go(res, back, 'Saved.');
}));

router.post('/drivers/:id/trip/:trip/delete', isLoggedIn, safe(async (req, res) => {
  const back = '/drivers/' + req.params.id, t = isId(req.params.trip) && await DriverTrip.findOne({ _id: req.params.trip, driver: isId(req.params.id) ? req.params.id : null }).lean();
  if (!t) return go(res, '/drivers', 'Not found.', true);
  if (S(t.by) !== S(req.user._id)) return go(res, back, 'Only the person who wrote it can delete it.', true);
  await DriverTrip.deleteOne({ _id: t._id });
  res.locals.daybookCtx = ((await Transport.findById(t.driver).select('name').lean()) || {}).name + ' · ' + C.rs(t.amount) + (t.note ? ' · ' + t.note : '');
  go(res, back, 'Deleted.');
}));

module.exports = router;
