// The "working" stock number on the item list, kept right when material comes back,
// a return is deleted, or an issued line / whole receipt is deleted.
//
// Returns saved before Dec 2026 did not put everything back in stock: scaffolding put back only
// Base Jack and Ledger 1.5ft, farma nothing. Returns saved now put all parts back and are marked
// stockBack: true, so deleting one takes back exactly what was added.
const productModel = require('./product');
const generalout = require('./generalout');
const returnitem = require('./returnitem');
const farmaout = require('./farmaout');
const farmain = require('./farmain');
const scaffoldingout = require('./scaffoldingout');
const scaffoldingin = require('./scaffoldingin');
const ttreceipt = require('./reciept');
const { mtFor } = require('./receiptRent');

const num = v => Number(v) || 0;

// Adds (or with a minus, takes away) pieces. An empty or broken stock number counts as 0.
async function addStock(find, qty, session) {
  if (!qty) return;
  const now = '$workingQuantity';
  const start = { $cond: [{ $and: [{ $isNumber: now }, { $ne: [now, NaN] }] }, now, 0] };
  await productModel.updateOne(find, [{ $set: { workingQuantity: { $add: [start, qty] } } }], { session });
}

// Closing an account with "return all": what is still out on each general item comes back into stock
async function returnAllGeneral(receiptId, generalIds, when, session, early) {   // early: came before 10 am (MT)
  for (const id of generalIds || []) {
    const line = await generalout.findById(id).session(session || null);
    if (!line) continue;
    const back = await returnitem.find({ _id: { $in: line.onngoing || [] } }).select('quantity').session(session || null).lean();
    const left = num(line.Quantity) - back.reduce((s, r) => s + num(r.quantity), 0);
    if (!(left > 0)) continue;
    const [ret] = await returnitem.create([{ Itemname: line.itemoutname, comment: 'account clear ', quantity: left, returndateActual: when, returndateAt: when, mtTick: mtFor(line.Dateandtime, when, early), ongoing: id, receipt: receiptId }], { session });
    await addStock({ itemName: line.itemoutname }, left, session);
    await ttreceipt.updateOne({ _id: receiptId }, { $push: { generalinreceipt: ret._id } }, { session });
    await generalout.updateOne({ _id: id }, { $push: { onngoing: ret._id } }, { session });
  }
}

// out: field on the issued line, back: field on the return, input: name on the form,
// item: name in the item list, label: what people read
const SCAFF_PARTS = [
  { out: 'cuplock10ftno', back: 'cuplock10ftno', input: 'cuplock10ftQty[]', item: 'Cuplock 10ft', label: 'Cuplock 10ft' },
  { out: 'cuplock8ftno', back: 'cuplock8ftno', input: 'cuplock8ftQty[]', item: 'Cuplock 8ft', label: 'Cuplock 8ft' },
  { out: 'cuplock5ftno', back: 'cuplock5ftno', input: 'cuplock5ftQty[]', item: 'Cuplock 5ft', label: 'Cuplock 5ft' },
  { out: 'ledger6ft5inchno', back: 'currentLedger6ft5in', input: 'ledger6ft5inQty[]', item: 'Ledger 6.5ft', label: 'Ledger 6.5ft' },
  { out: 'ledger5ftno', back: 'ledger5ftno', input: 'ledger5ftQty[]', item: 'Ledger 5ft', label: 'Ledger 5ft' },
  { out: 'ledger3ftno', back: 'ledger3ftno', input: 'ledger3ftQty[]', item: 'Ledger 3ft', label: 'Ledger 3ft' },
  { out: 'ledger1_5ftno', back: 'ledger1_5ftno', input: 'ledger1_5ftQty[]', item: 'Ledger 1.5ft', label: 'Ledger 1.5ft', old: true },
  { out: 'pinscaffoldingno', back: 'pinscaffoldingno', input: 'pinscaffoldingQty[]', item: 'Pin', label: 'Pin' },
  { out: 'basejackno', back: 'basejackno', input: 'basejackQty[]', item: 'Base Jack', label: 'Base Jack', old: true },
  { out: 'wheelscaffolding', back: 'wheelscaffolding', input: 'wheelQty[]', item: 'Wheel', label: 'Wheel' },
  { out: 'woodernchaliscaffolding', back: 'woodernchaliscaffolding', input: 'woodenChaliQty[]', item: 'Woodern Chali', label: 'Wooden Chali' },
  { out: 'steelchalscaffolding', back: 'steelchalscaffolding', input: 'steelChaliQty[]', item: 'Steel Chali', label: 'Steel Chali' },
];
const FARMA_PARTS = [9, 12, 15, 18, 21, 24, 27].map(n => {
  const f = 'plate' + n + 'inchfarma';
  return { out: f, back: f, input: 'quantity' + n + '[]', item: 'Farma Plate ' + n + '"', label: 'Plate ' + n + '"' };
});
// Plates of each height are separate items in the list, told apart by this category
const FARMA_HEIGHT = { 'Height 5ft': '3', 'Height 6ft': '4', 'Height 9ft': '5', 'Height 10ft': '6' };

const KINDS = {
  scaffolding: {
    title: 'Scaffolding return', word: 'scaffolding', save: '/saveScaffoldingReturn/',
    Out: scaffoldingout, In: scaffoldingin, onReceipt: 'scaffoldingitemreceipt', returns: 'returnscaffolding',
    sets: 'quantityscaffolding', given: 'Dateandtimescaffolding', at: 'Dateandtimescaffoldingreturn', parts: SCAFF_PARTS,
    name: s => 'Scaffolding ' + [s.lengthoutscaffolding, s.heightoutscaffolding, s.breadthscaffolding].filter(Boolean).join(' × '),
    find: (line, p) => ({ itemName: p.item }),
    link: (line) => ({ parentOut: line._id }),
  },
  farma: {
    title: 'Farma return', word: 'farma', save: '/savereturnfarmaitem/',
    Out: farmaout, In: farmain, onReceipt: 'farmaitemreceipt', returns: 'onngoing',
    sets: 'noofsetsfarma', given: 'Dateandtimefarma', at: 'returndateAt', parts: FARMA_PARTS,
    name: s => 'Farma ' + s.length1farma + ' × ' + s.length2farma + (s.heightfarma ? ' (' + s.heightfarma + ')' : ''),
    find: (line, p) => ({ itemName: p.item, itemCategory: FARMA_HEIGHT[line.heightfarma] || '-' }),
    link: (line, receiptId) => ({ ongoing: line._id, receipt: receiptId }),
    alsoOnReceipt: 'farmainreceipt',
    // Usually only the sets are written, not the plates: then the plates came back in the same share as the sets
    share: true,
  },
};

// Pieces of each part that came back with one return
function partsBack(kind, line, ret) {
  const typed = kind.parts.map(p => num(ret[p.back]));
  const sets = num(line[kind.sets]);
  if (!kind.share || !sets || typed.some(Boolean)) return typed;
  return kind.parts.map(p => Math.round(num(line[p.out]) * num(ret[kind.sets]) / sets));
}
// …and how much of it was put back in stock when the return was saved
const stockedBack = (kind, line, ret) => partsBack(kind, line, ret).map((q, k) => (ret.stockBack === true || kind.parts[k].old ? q : 0));

async function returnIntoStock(kind, line, ret, session, sign = 1) {
  const qty = stockedBack(kind, line, ret);
  for (let k = 0; k < qty.length; k++) await addStock(kind.find(line, kind.parts[k]), sign * qty[k], session);
}

// Deletes one return of a scaffolding or farma. false = it was not there.
async function deleteReturn(kind, id, session) {
  const ret = await kind.In.findById(id).session(session).lean();
  if (!ret) return false;
  const line = await kind.Out.findOne({ [kind.returns]: ret._id }).session(session).lean();
  if (line) await returnIntoStock(kind, line, ret, session, -1);
  await kind.Out.updateMany({ [kind.returns]: ret._id }, { $pull: { [kind.returns]: ret._id } }, { session });
  if (kind.alsoOnReceipt) await ttreceipt.updateMany({ [kind.alsoOnReceipt]: ret._id }, { $pull: { [kind.alsoOnReceipt]: ret._id } }, { session });
  await kind.In.deleteOne({ _id: ret._id }, { session });
  return ret;
}

// Deletes an issued scaffolding or farma with its returns: whatever is not in stock yet goes back
async function deleteLine(kind, id, session) {
  const line = await kind.Out.findById(id).populate(kind.returns).session(session).lean();
  if (!line) return false;
  const rets = (line[kind.returns] || []).filter(r => r && r._id);
  const stocked = rets.map(r => stockedBack(kind, line, r));
  for (let k = 0; k < kind.parts.length; k++) {
    const left = num(line[kind.parts[k].out]) - stocked.reduce((t, q) => t + q[k], 0);
    await addStock(kind.find(line, kind.parts[k]), left, session);
  }
  await ttreceipt.updateMany({ [kind.onReceipt]: line._id }, { $pull: { [kind.onReceipt]: line._id } }, { session });
  if (rets.length) {
    const ids = rets.map(r => r._id);
    if (kind.alsoOnReceipt) await ttreceipt.updateMany({ [kind.alsoOnReceipt]: { $in: ids } }, { $pull: { [kind.alsoOnReceipt]: { $in: ids } } }, { session });
    await kind.In.deleteMany({ _id: { $in: ids } }, { session });
  }
  await kind.Out.deleteOne({ _id: line._id }, { session });
  return line;
}

// General items (Ghodi, Stair…): their returns have always been put back in stock
async function deleteGeneralReturn(id, session) {
  const ret = await returnitem.findById(id).session(session).lean();
  if (!ret) return false;
  await addStock({ itemName: ret.Itemname }, -num(ret.quantity), session);
  await generalout.updateMany({ onngoing: ret._id }, { $pull: { onngoing: ret._id } }, { session });
  await ttreceipt.updateMany({ generalinreceipt: ret._id }, { $pull: { generalinreceipt: ret._id } }, { session });
  await returnitem.deleteOne({ _id: ret._id }, { session });
  return ret;
}
async function deleteGeneral(id, session) {
  const line = await generalout.findById(id).populate('onngoing').session(session).lean();
  if (!line) return false;
  const rets = (line.onngoing || []).filter(r => r && r._id);
  await addStock({ itemName: line.itemoutname }, num(line.Quantity) - rets.reduce((t, r) => t + num(r.quantity), 0), session);
  await ttreceipt.updateMany({ generalitemreceipt: line._id }, { $pull: { generalitemreceipt: line._id } }, { session });
  if (rets.length) {
    const ids = rets.map(r => r._id);
    await ttreceipt.updateMany({ generalinreceipt: { $in: ids } }, { $pull: { generalinreceipt: { $in: ids } } }, { session });
    await returnitem.deleteMany({ _id: { $in: ids } }, { session });
  }
  await generalout.deleteOne({ _id: line._id }, { session });
  return line;
}

module.exports = { KINDS, addStock, returnAllGeneral, partsBack, returnIntoStock, deleteReturn, deleteLine, deleteGeneralReturn, deleteGeneral };
