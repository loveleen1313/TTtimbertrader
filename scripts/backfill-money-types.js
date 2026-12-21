/*
  One-off: give old money entries (moneyinandout) the transactionType that newer entries get,
  but only where the type is certain from the links the app itself makes:

    - linked to a rental receipt (its `receipt` field, or listed in a receipt's moneyreceipt) → Rent
      (every place in the app that ties money to a receipt records it as Rent)
    - linked to a sale bill (listed in a sale's moneyreceipt) and commented "Sale receipt …" → Business Sale

  Entries with no such link (staff advances, petrol, refreshment …) are left alone.
  Only entries that still have no type are touched.

  Usage (from the project folder):
    node scripts/backfill-money-types.js           dry run: shows what it would change
    node scripts/backfill-money-types.js --apply   saves a backup to backups/, then changes them
    node scripts/backfill-money-types.js --undo backups/money-types-....json   puts them back to no type
*/
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const APPLY = process.argv.includes('--apply');
const undoAt = process.argv.indexOf('--undo');
const NO_TYPE = { $or: [{ transactionType: { $exists: false } }, { transactionType: null }, { transactionType: '' }] };

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const M = db.collection('moneyinandouts');

  if (undoAt > -1) {
    const file = process.argv[undoAt + 1];
    const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
    let n = 0;
    for (const [type, ids] of Object.entries(backup.changed)) {
      const r = await M.updateMany({ _id: { $in: ids.map(id => new mongoose.Types.ObjectId(id)) }, transactionType: type }, { $unset: { transactionType: '' } });
      n += r.modifiedCount;
    }
    console.log('Undone: ' + n + ' entries set back to no type.');
    return mongoose.disconnect();
  }

  const linked = async (coll, field) => {
    const s = new Set();
    for await (const d of db.collection(coll).find({ [field + '.0']: { $exists: true } }).project({ [field]: 1 })) (d[field] || []).forEach(x => s.add(String(x)));
    return s;
  };
  const fromReceipt = await linked('ttreceipts', 'moneyreceipt');
  const fromSale = await linked('sales', 'moneyreceipt');

  const rent = [], sale = [];
  for await (const m of M.find(NO_TYPE).project({ receipt: 1, comment: 1 })) {
    const id = String(m._id);
    if (m.receipt || fromReceipt.has(id)) rent.push(m._id);
    else if (fromSale.has(id) && /^\s*sale receipt/i.test(String(m.comment || ''))) sale.push(m._id);
  }
  const left = await M.countDocuments(NO_TYPE) - rent.length - sale.length;
  console.log(`Entries with no type that are linked to a receipt  → Rent:          ${rent.length}`);
  console.log(`Entries with no type that are linked to a sale bill → Business Sale: ${sale.length}`);
  console.log(`Left without a type (no link that proves the type):                  ${left}`);

  if (!APPLY) { console.log('\nDry run: nothing was changed. Run again with --apply.'); return mongoose.disconnect(); }

  const dir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `money-types-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify({ changedAt: new Date(), note: 'These entries had no transactionType before', changed: { Rent: rent.map(String), 'Business Sale': sale.map(String) } }));
  console.log('\nBackup saved: ' + file);

  const r1 = await M.updateMany({ _id: { $in: rent }, ...NO_TYPE }, { $set: { transactionType: 'Rent' } });
  const r2 = await M.updateMany({ _id: { $in: sale }, ...NO_TYPE }, { $set: { transactionType: 'Business Sale' } });
  console.log(`Set Rent on ${r1.modifiedCount} entries, Business Sale on ${r2.modifiedCount} entries.`);
  await mongoose.disconnect();
})().catch(async e => {
  console.error('Failed:', e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
