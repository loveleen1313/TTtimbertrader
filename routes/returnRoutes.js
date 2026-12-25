// Scaffolding and farma coming back from a customer, and deleting items or returns from a receipt.
//   GET  /scaffolding/return/:id, /returnfarmaitem/:id          the form (receipt id): what is still out, part by part
//   POST /saveScaffoldingReturn/:id, /savereturnfarmaitem/:id   saves it and puts the parts back in stock
//   GET  /scaffolding/delete/:id, /deletefarmaitem/:id, /deletegeneralitem/:id     delete one return
//   GET  /deletescaffolding/:id, /deletefarma/:id, /deletegeneral/:id              delete an issued item
//   GET  /deletereceipt/:id                                     delete a whole receipt
// Everything one button does is saved together or not at all.
const express = require('express');
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const ttreceipt = require('./reciept');
const moneyinandout = require('./moneyinandout');
const charges = require('./charges');
const DriverTrip = require('./driverTripModel');
const returnitem = require('./returnitem');
const generalout = require('./generalout');
const S = require('./stockBack');
const { mtFor } = require('./receiptRent');

const router = express.Router();
const num = v => Number(v) || 0;
const list = v => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const isId = (req, res, next) => (mongoose.isValidObjectId(req.params.id) ? next() : next('route'));
class Problem extends Error {}   // something to tell the person, not a crash

async function together(work) {
  const session = await mongoose.startSession();
  try { let out; await session.withTransaction(async () => { out = await work(session); }); return out; } finally { await session.endSession(); }
}

// One scaffolding / farma: given, already back and still out, for the sets and for every part
function status(kind, line) {
  const rets = (line[kind.returns] || []).filter(r => r && r._id);
  const backBy = rets.map(r => S.partsBack(kind, line, r));
  const setsGiven = num(line[kind.sets]), setsBack = rets.reduce((t, r) => t + num(r[kind.sets]), 0);
  const parts = kind.parts.map((p, k) => {
    const given = num(line[p.out]), back = backBy.reduce((t, q) => t + q[k], 0);
    return { input: p.input, label: p.label, given, back, out: Math.max(0, given - back) };
  });
  const at = line[kind.given];
  return {
    id: String(line._id), name: kind.name(line),
    date: at ? moment.utc(at).format('D MMM YYYY') : '', day: at ? moment.utc(at).format('YYYY-MM-DD') : '',
    setsGiven, setsBack, setsOut: Math.max(0, setsGiven - setsBack), returns: rets.length, parts,
    done: setsGiven - setsBack <= 0 && parts.every(p => p.out === 0),
  };
}

async function showForm(kind, req, res, next, extra) {
  const r = await ttreceipt.findById(req.params.id)
    .populate({ path: kind.onReceipt, populate: { path: kind.returns } })
    .populate('receiptclientname').populate('receiptclientsitename').lean();
  if (!r) return next();
  const x = extra || {};
  res.status(x.message ? 400 : 200).render('returnForm', {
    title: kind.title, word: kind.word, action: kind.save + r._id, partsOptional: !!kind.share,
    receipt: {
      id: String(r._id), no: r.receiptChallannumber || '',
      client: (r.receiptclientname && r.receiptclientname.clientName) || '',
      site: (r.receiptclientsitename && r.receiptclientsitename.clientNamesite) || '',
      closed: Number(r.final) === 1,
    },
    lines: (r[kind.onReceipt] || []).filter(s => s && s._id).map(s => status(kind, s)),
    message: x.message || '', askMore: !!x.askMore,
    when: (x.body && x.body.datetimeshow) || moment.tz('Asia/Kolkata').format('YYYY-MM-DDTHH:mm'),
    mt: !!(x.body && x.body.mtTick), mtOwn: !!x.body, entered: x.entered || {},
  });
}

async function saveReturn(kind, req, res, next) {
  const b = req.body;
  // The form sends every part for every scaffolding, so row i always belongs to the i-th one
  const ids = list(b['idd[]']), sets = list(b['quantity[]']), notes = list(b['Comment[]']);
  const cols = kind.parts.map(p => list(b[p.input]));
  const entered = {};
  ids.forEach((id, i) => {
    entered[id] = { sets: sets[i] || '', comment: notes[i] || '' };
    kind.parts.forEach((p, k) => { entered[id][p.input] = cols[k][i] || ''; });
  });
  let askMore = false;
  try {
    if (!ids.length || [sets, ...cols].some(c => c.length !== ids.length)) throw new Problem('This page was opened before an update. Please fill it again.');
    const whole = (v, what) => {
      const s = String(v == null ? '' : v).trim();
      if (!s) return 0;
      if (!/^\d{1,6}$/.test(s)) throw new Problem(what + ': write a whole number, 0 or more.');
      return Number(s);
    };
    const when = moment.utc(String(b.datetimeshow || ''), 'YYYY-MM-DDTHH:mm', true);
    if (!when.isValid()) throw new Problem('Choose the date and time of the return.');

    await together(async session => {
      askMore = false;
      const gone = 'One ' + kind.word + ' is no longer on this receipt. Please check and fill again.';
      const r = await ttreceipt.findById(req.params.id).select(kind.onReceipt).session(session).lean();
      const onReceipt = new Set(((r && r[kind.onReceipt]) || []).map(String));
      const tooMany = [];
      let saved = 0;
      for (let i = 0; i < ids.length; i++) {
        const line = onReceipt.has(String(ids[i])) && await kind.Out.findById(ids[i]).populate(kind.returns).session(session).lean();
        if (!line) throw new Problem(gone);
        const st = status(kind, line);
        const n = whole(sets[i], st.name + ' sets');
        const qty = kind.parts.map((p, k) => whole(cols[k][i], st.name + ' ' + p.label));
        if (!n && !qty.some(Boolean)) continue;
        // The first return stops the rent, so it must say how many sets came back
        if (!n && !st.returns) throw new Problem(st.name + ': write how many sets came back too, not only the parts.');
        if (st.day && when.format('YYYY-MM-DD') < st.day) throw new Problem(st.name + ' was given on ' + st.date + '. The return date is before that.');
        if (n > st.setsOut) tooMany.push(st.name + ': ' + n + ' sets (only ' + st.setsOut + ' out)');
        st.parts.forEach((p, k) => { if (qty[k] > p.out) tooMany.push(st.name + ' ' + p.label + ': ' + qty[k] + ' (only ' + p.out + ' out)'); });

        const doc = { comment: String(notes[i] || '').trim(), [kind.at]: when.toDate(), mtTick: mtFor(line[kind.given], when.toDate(), b.mtTick), [kind.sets]: n, stockBack: true, ...kind.link(line, req.params.id) };
        kind.parts.forEach((p, k) => { doc[p.back] = qty[k]; });
        const [ret] = await kind.In.create([doc], { session });
        await kind.Out.updateOne({ _id: line._id }, { $push: { [kind.returns]: ret._id } }, { session });
        if (kind.alsoOnReceipt) await ttreceipt.updateOne({ _id: req.params.id }, { $push: { [kind.alsoOnReceipt]: ret._id } }, { session });
        await S.returnIntoStock(kind, line, ret, session);
        saved++;
      }
      if (!saved) throw new Problem('Nothing was filled. Write how much came back.');
      if (tooMany.length && b.allowMore !== 'yes') { askMore = true; throw new Problem('More is coming back than is out. ' + tooMany.join('; ') + '.'); }
    });
    res.redirect('/return/' + req.params.id);
  } catch (e) {
    if (!(e instanceof Problem)) console.error(kind.title + ' not saved:', e);
    const message = e instanceof Problem ? e.message : 'It could not be saved. Nothing was changed. Please try again.';
    await showForm(kind, req, res, next, { message, askMore, body: b, entered });
  }
}

const K = S.KINDS;
[['/scaffolding/return/:id', K.scaffolding], ['/returnfarmaitem/:id', K.farma]]
  .forEach(([p, kind]) => router.get(p, isId, (req, res, next) => showForm(kind, req, res, next).catch(next)));
Object.values(K).forEach(kind => router.post(kind.save + ':id', isId, (req, res, next) => saveReturn(kind, req, res, next).catch(next)));

// General items (Ghodi, Stair…)
router.post('/savereturngeneralitem/:id', isId, async (req, res, next) => {
  const b = req.body, names = list(b['itemname[]']), ids = list(b['idd[]']), qtys = list(b['quantity[]']), notes = list(b['Comment[]']);
  const when = moment.utc(String(b.datetimeshow || ''), 'YYYY-MM-DDTHH:mm', true);
  if (!when.isValid()) return res.status(400).send('Choose the date and time of the return, then save again.');
  try {
    await together(async session => {
      for (let i = 0; i < ids.length; i++) {
        const quantity = parseInt(qtys[i], 10);
        if (!(quantity > 0) || !mongoose.isValidObjectId(ids[i])) continue;
        const line = await generalout.findById(ids[i]).select('Dateandtime').session(session).lean();
        const [ret] = await returnitem.create([{
          Itemname: names[i], comment: notes[i], quantity, returndateAt: when.toDate(), receipt: req.params.id, ongoing: ids[i], mtTick: mtFor(line && line.Dateandtime, when.toDate(), b.mtTick),
        }], { session });
        await generalout.updateOne({ _id: ids[i] }, { $push: { onngoing: ret._id } }, { session });
        await ttreceipt.updateOne({ _id: req.params.id }, { $push: { generalinreceipt: ret._id } }, { session });
        await S.addStock({ itemName: ret.Itemname }, quantity, session);
      }
    });
    res.redirect('/return/' + req.params.id);
  } catch (e) { next(e); }
});

// ---- deleting ----
const remove = (path, work, to, list) => router.get(path, isId, async (req, res, next) => {
  try {
    const on = list && await ttreceipt.findOne({ [list]: req.params.id }).select('_id').lean();   // the receipt it is on, to go back there
    const gone = await together(session => work(req.params.id, session));
    if (!gone) return res.status(404).send('This is already deleted.');
    res.redirect(on ? '/return/' + on._id : to(req, gone));
  } catch (e) { next(e); }
});
const toReceipts = () => '/ttreceiptall';
const toBack = (req, ret) => (ret.receipt ? '/return/' + ret.receipt : req.get('Referrer') || '/ttreceiptall');
remove('/scaffolding/delete/:id', (id, s) => S.deleteReturn(K.scaffolding, id, s), toBack);
remove('/deletefarmaitem/:id', (id, s) => S.deleteReturn(K.farma, id, s), toBack);
remove('/deletegeneralitem/:id', S.deleteGeneralReturn, toBack);
remove('/deletescaffolding/:id', (id, s) => S.deleteLine(K.scaffolding, id, s), toReceipts, 'scaffoldingitemreceipt');
remove('/deletefarma/:id', (id, s) => S.deleteLine(K.farma, id, s), toReceipts, 'farmaitemreceipt');
remove('/deletegeneral/:id', S.deleteGeneral, toReceipts, 'generalitemreceipt');

// A whole receipt: its items go back in stock; its money entries and charges are deleted with it, as before
remove('/deletereceipt/:id', async (id, session) => {
  const r = await ttreceipt.findById(id).session(session).lean();
  if (!r) return false;
  for (const x of r.generalitemreceipt || []) await S.deleteGeneral(x, session);
  for (const x of r.farmaitemreceipt || []) await S.deleteLine(K.farma, x, session);
  for (const x of r.scaffoldingitemreceipt || []) await S.deleteLine(K.scaffolding, x, session);
  await moneyinandout.deleteMany({ _id: { $in: r.moneyreceipt || [] } }, { session });
  for (const x of r.additionalcharges || []) await charges.remove(x, session);   // with the driver's payment and the stock of an item
  await DriverTrip.deleteMany({ receipt: r._id }, { session });                   // fares the driver takes at the site
  await ttreceipt.deleteOne({ _id: r._id }, { session });
  return r;
}, toReceipts);

module.exports = router;
