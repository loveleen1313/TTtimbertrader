// The slip for the people who hand the material out and drive it: one A5 page in two parts, no rent and no prices on it.
// The driver's part says how much money to take at the site: what is pending on the receipt (for the shop), and his fare (he keeps it).
//   GET /print/:id?slip=1        what was given last (one day)      ?slip=2   everything on the receipt
// It has the address of the challan, so "Print at shop" prints it too: there the look says g1 or g2 (public/javascripts/slip-paper.js).
const express = require('express');
const ttreceipt = require('./reciept');
const receiptMoney = require('./receiptMoney');
const DriverTrip = require('./driverTripModel');
const { kindFromName } = require('./charges');
const { PLATES, SCAFF_PARTS } = require('./stockCalc');
require('./moneyinandout'); require('./generalout'); require('./farmaout'); require('./scaffoldingout'); require('./additionalcharges'); require('./transport'); require('./clientsite'); require('./client');

const router = express.Router();
const S = v => String(v == null ? '' : v).trim();
const num = v => Number(v) || 0;
const dayOf = d => (d && !isNaN(new Date(d)) ? new Date(d).toISOString().slice(0, 10) : '');      // item dates are India clock time saved as UTC
const dayIn = d => (d ? dayOf(+new Date(d) + 5.5 * 36e5) : '');                                       // real time

// Every line of the receipt: { day, name, qty, unit, parts: [{ name, qty }] }
function linesOf(r) {
  const out = [];
  (r.generalitemreceipt || []).forEach(i => { if (i && num(i.Quantity) > 0) out.push({ day: dayOf(i.Dateandtime), name: S(i.itemoutname), qty: num(i.Quantity), parts: [] }); });
  (r.farmaitemreceipt || []).forEach(i => {
    if (!i) return;
    const parts = PLATES.map(n => ({ name: 'Plate ' + n + '"', qty: num(i['plate' + n + 'inchfarma']) })).filter(p => p.qty > 0);
    out.push({ day: dayOf(i.Dateandtimefarma), farma: true, name: 'Farma ' + S(i.length1farma) + ' x ' + S(i.length2farma) + (S(i.heightfarma) ? ' (' + S(i.heightfarma) + ')' : ''), qty: num(i.noofsetsfarma), unit: 'set', parts });
  });
  (r.scaffoldingitemreceipt || []).forEach(i => {
    if (!i) return;
    const parts = SCAFF_PARTS.map(([f, name]) => ({ name, qty: num(i[f]) })).filter(p => p.qty > 0);
    out.push({ day: dayOf(i.Dateandtimescaffolding), name: 'Scaffolding ' + [i.lengthoutscaffolding, i.heightoutscaffolding, i.breadthscaffolding].map(S).join(' x ') + ' ft', qty: num(i.quantityscaffolding), unit: 'set', parts });
  });
  // nut bolts and spanners are written once for the whole receipt: they go with the first farma
  const f = out.filter(l => l.farma).sort((a, b) => a.day.localeCompare(b.day))[0];
  [['Nut bolt', r.nutboltfarma], ['Spanner', r.keyfarma]].forEach(([name, q]) => { if (num(q) > 0) (f ? f.parts : out).push({ day: dayOf(r.receiptdate), name, qty: num(q), small: true, parts: [] }); });
  (r.additionalcharges || []).forEach(c => { if (c && c.kind === 'item' && num(c.qty) > 0) out.push({ day: dayIn(c.addedAt), name: S(c.additionalchargesName), qty: num(c.qty), parts: [] }); });
  return out;
}
function slipOf(r, all, trips = []) {   // trips: fares of this receipt the driver takes at the site
  const lines = linesOf(r), days = [...new Set(lines.map(l => l.day).filter(Boolean))].sort(), last = days[days.length - 1] || '';
  const mine = all || days.length < 2 ? lines : lines.filter(l => l.day === last);
  const c = r.receiptclientname || {}, s = r.receiptclientsitename;
  const trip = trips.map(t => ({ kind: 'transport', driver: t.driver, addedAt: t.createdAt })).concat(r.additionalcharges || []).filter(x => x && x.kind === 'transport' && x.driver && x.driver.name && (all || days.length < 2 || dayIn(x.addedAt) >= last)).pop();
  // fares written for this trip: from the evening before the material went up to 3 days later (a later one is for bringing it back)
  const before = days[days.length - 2] || '', forTrip = at => { const d = dayIn(at), late = (Date.parse(d) - Date.parse(last)) / 864e5; return all || !last || (late <= 3 && (late >= 0 || !before || (late >= -1 && d > before))); };
  const sum = l => l.reduce((n, x) => n + num(x.additionalchargesCost), 0);
  const fares = (r.additionalcharges || []).filter(x => x && x.kind === 'transport' && x.addedAt && num(x.additionalchargesCost) > 0 && forTrip(x.addedAt));
  const open = Number(r.final) !== 1, his = !open ? [] : trips.filter(t => forTrip(t.createdAt));
  const keep = his.reduce((n, t) => n + num(t.amount), 0), pending = open ? receiptMoney.pending(r) : 0;                        // his part of the fare stays with him
  const ours = (open ? sum(fares.filter(x => x.got === 'site')) : 0) + his.reduce((n, t) => n + num(t.cost) - num(t.amount), 0);   // our own vehicle: the fare, or our part of it, comes to the shop
  // a driver is chosen but nobody wrote his fare ("Self" = the customer takes it himself; old charges only have a name)
  const oldFare = (r.additionalcharges || []).some(x => x && !x.kind && !x.addedAt && kindFromName(S(x.additionalchargesName)) === 'transport');
  const noFare = open && !!S(r.transportinfo) && !/^self$/i.test(S(r.transportinfo)) && !fares.length && !his.length && !oldFare;
  const phones = [...new Set([s && s.phonesite, c.phone].map(S).filter(Boolean))];
  return {
    id: S(r._id), no: S(r.receiptChallannumber), all: !!all, days: days.length, day: all ? dayOf(r.receiptdate) : last || dayOf(r.receiptdate), lines: mine,
    pieces: mine.flatMap(l => (l.parts.length ? l.parts : [l])).reduce((n, p) => n + (p.small ? 0 : p.qty), 0), bolts: mine.some(l => l.small || l.parts.some(p => p.small)),   // nobody counts nut bolts one by one
    godown: r.godown && r.godown.name ? S(r.godown.name) : '', name: S(c.clientName), site: s ? S(s.clientNamesite) : '', phones,
    money: { noFare, pending, ours, keep, shop: pending + ours, take: pending + ours + keep, got: sum(fares.filter(x => x.got === 'got')), bill: sum(fares.filter(x => x.got === 'bill')), ask: sum(fares.filter(x => !x.got)) },
    address: S(s && s.addresssite) || S(c.address), driver: trip ? S(trip.driver.name) : '', driverPhone: trip ? S(trip.driver.phoneNumber) : '', vehicle: trip ? S(trip.driver.plateNumber) : '', transport: S(r.transportinfo)
  };
}

router.get('/print/:id', async (req, res, next) => {
  const look = req.query.pdf === '1' ? (/g([12])/.exec(S(req.query.o)) || [])[1] : S(req.query.slip);
  if (look !== '1' && look !== '2') return next();
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).send('This receipt was not found.');
  try {
    const r = await ttreceipt.findById(req.params.id).populate([{ path: 'receiptclientname', select: 'clientName phone address' }, { path: 'receiptclientsitename' }, { path: 'godown', select: 'name' }, { path: 'moneyreceipt', select: 'inandout amount modeofpayment Dateandtimeinandout' },
      { path: 'generalitemreceipt', select: 'itemoutname Quantity Dateandtime' }, { path: 'farmaitemreceipt' }, { path: 'scaffoldingitemreceipt' }, { path: 'additionalcharges', populate: { path: 'driver' } }]).lean();
    if (!r) return res.status(404).send('This receipt was not found.');
    const trips = await DriverTrip.find({ receipt: r._id }).sort({ createdAt: 1 }).populate('driver').lean();
    res.render('godownslip', { slip: slipOf(r, look === '2', trips) });
  } catch (e) { next(e); }
});

module.exports = router;
module.exports.slipOf = slipOf;
