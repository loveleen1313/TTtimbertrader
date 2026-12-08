/*
  One-off cleanup: remove the empty "account clear" return entries that clearing a receipt
  used to add for items that were already fully returned.

  Only removes an entry when ALL of these hold, so no bill total or date changes:
    - comment starts with "account clear" and quantity is 0
    - it is at the end of its item's return list (bills show it as a final ₹0 row)
    - the item's returns add up to exactly the quantity that went out
  Anything else is only counted and left alone.

  Usage (from the project folder):
    node scripts/cleanup-zero-clear-returns.js            dry run: shows what it would remove, changes nothing
    node scripts/cleanup-zero-clear-returns.js --apply    saves a backup to backups/, then removes them
*/
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const generalout = require('../routes/generalout');
const returnitem = require('../routes/returnitem');
const ttreceipt = require('../routes/reciept');

const APPLY = process.argv.includes('--apply');
const isClear = r => /^account clear/i.test(String(r.comment || ''));
const qty = r => Number(r.quantity) || 0;
// Truly empty: quantity is 0 (missing or blank quantities are not treated as empty)
const isEmpty = r => r.quantity === 0 || r.quantity === '0';

(async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const items = await generalout.find({ 'onngoing.0': { $exists: true } }).select('Quantity onngoing itemoutname').lean();
  const allIds = items.flatMap(i => i.onngoing.map(String));
  const returns = new Map((await returnitem.find({ _id: { $in: allIds } }).lean()).map(r => [String(r._id), r]));

  const remove = [];          // { item, ret }
  const seen = new Set();
  let skippedMiddle = 0, skippedNotFull = 0, missingRefs = 0;

  for (const item of items) {
    const list = item.onngoing.map(id => returns.get(String(id)));
    missingRefs += list.filter(r => !r).length;
    const present = list.filter(Boolean);
    const zeroClears = present.filter(r => isClear(r) && isEmpty(r));
    if (!zeroClears.length) continue;

    const fullyBack = present.reduce((s, r) => s + qty(r), 0) === (Number(item.Quantity) || 0);
    // Trailing run of empty clear entries at the end of the list
    const trailing = [];
    for (let i = list.length - 1; i >= 0 && list[i] && isClear(list[i]) && isEmpty(list[i]); i--) trailing.push(list[i]);

    if (!fullyBack) { skippedNotFull += zeroClears.length; continue; }
    skippedMiddle += zeroClears.length - trailing.length;
    trailing.forEach(ret => { if (!seen.has(String(ret._id))) { seen.add(String(ret._id)); remove.push({ item, ret }); } });
  }

  // Raw collection: Mongoose would turn '0' into 0 and miss the entries stored as text
  const raw = returnitem.collection;
  const EMPTY = { comment: /^account clear/i, quantity: { $in: [0, '0'] } };
  const totalZero = await raw.countDocuments(EMPTY);
  const linked = new Set(allIds);
  const unlinked = (await raw.find(EMPTY, { projection: { _id: 1 } }).toArray())
    .filter(r => !linked.has(String(r._id))).length;
  const receiptsTouched = new Set(remove.map(x => String(x.ret.receipt))).size;

  console.log(`Empty "account clear" return entries in the database: ${totalZero}`);
  console.log(`  safe to remove (final ₹0 row on a fully returned item): ${remove.length}  on ${receiptsTouched} receipts`);
  console.log(`  left alone, in the middle of an item's returns:           ${skippedMiddle}`);
  console.log(`  left alone, item not fully returned:                       ${skippedNotFull}`);
  console.log(`  left alone, not linked to any item:                        ${unlinked}`);
  if (missingRefs) console.log(`  (note: ${missingRefs} item links point to return entries that no longer exist; not touched)`);

  if (!APPLY) {
    console.log('\nDry run: nothing was changed. Run again with --apply to remove them.');
    return mongoose.disconnect();
  }
  if (!remove.length) { console.log('\nNothing to remove.'); return mongoose.disconnect(); }

  // Backup first: the entries and the links that point to them, so this can be undone
  const ids = remove.map(x => x.ret._id);
  const receipts = await ttreceipt.find({ generalinreceipt: { $in: ids } }).select('_id generalinreceipt').lean();
  const dir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `zero-clear-returns-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify({
    removedAt: new Date(),
    returnitems: remove.map(x => x.ret),
    generaloutLinks: remove.map(x => ({ generalout: x.item._id, onngoing: x.item.onngoing })),
    receiptLinks: receipts
  }, null, 1));
  console.log('\nBackup saved: ' + file);

  const pulledItems = await generalout.updateMany({ onngoing: { $in: ids } }, { $pull: { onngoing: { $in: ids } } });
  const pulledReceipts = await ttreceipt.updateMany({ generalinreceipt: { $in: ids } }, { $pull: { generalinreceipt: { $in: ids } } });
  const deleted = await raw.deleteMany({ _id: { $in: ids }, ...EMPTY });
  console.log(`Removed ${deleted.deletedCount} entries; unlinked from ${pulledItems.modifiedCount} items and ${pulledReceipts.modifiedCount} receipts.`);
  await mongoose.disconnect();
})().catch(async e => {
  console.error('Cleanup failed:', e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
