// Gives a number to the sales made before sale receipts had one, oldest first, year by year (S/25/0001 …).
//   node scripts/number-old-sales.js          only shows what it would do
//   node scripts/number-old-sales.js --write  saves the numbers
// Run it after the new version is live: the numbers of new sales start after the old ones, so they never meet.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mongoose = require('mongoose');
const { seriesOf, format } = require('../routes/saleNumber');
const Sale = require('../routes/Sale');

async function numberOld(write) {
  const Counter = mongoose.model('ReceiptCounter');
  const old = await Sale.find({ $or: [{ saleNo: { $exists: false } }, { saleNo: '' }, { saleNo: null }] }).sort({ createdAt: 1, _id: 1 }).select('createdAt').lean();
  const years = new Map();
  for (const s of old) { const y = seriesOf(s.createdAt || s._id.getTimestamp()); if (!years.has(y.id)) years.set(y.id, { y, list: [] }); years.get(y.id).list.push(s); }
  const out = [];
  for (const { y, list } of years.values()) {
    const used = new Set((await Sale.find({ saleNo: new RegExp('^' + y.start) }).select('saleNo').lean()).map(s => s.saleNo));
    let n = 0; const ops = [];
    for (const s of list) { do n++; while (used.has(format(y, n))); ops.push({ updateOne: { filter: { _id: s._id }, update: { $set: { saleNo: format(y, n) } }, timestamps: false } }); }
    out.push(list.length + ' sales: ' + format(y, 1) + ' to ' + format(y, n));
    if (!write) continue;
    await Counter.updateOne({ _id: y.id }, { $max: { seq: n } }, { upsert: true });   // first, so a new sale never takes one of these
    await Sale.bulkWrite(ops);
  }
  return out;
}
module.exports = numberOld;

if (require.main === module) (async () => {
  const write = process.argv.includes('--write');
  try { await mongoose.connect(process.env.MONGO_URI); console.log((await numberOld(write)).join('\n') || 'Every sale has a number.'); console.log(write ? 'Saved.' : 'Nothing was saved. Add --write to save.'); }
  catch (e) { console.error(String(e.message).replace(/mongodb\S+/g, '…')); process.exitCode = 1; }
  await mongoose.disconnect();
})();
