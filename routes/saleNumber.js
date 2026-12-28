// Numbers of sale receipts: S/26/1263, S/26/1264 … and from 1 January a new count: S/27/0001 …
// Given when the sale is SAVED (India date of that moment), from one counter, so two people saving
// together never get the same number. Sales made before this had no number (scripts/number-old-sales.js gives them one).
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const Sale = require('./Sale');
require('./receiptNumber');   // the counters are kept together with those of the rent receipts

const TZ = 'Asia/Kolkata';
const now = { date: () => new Date() };   // tests put another date here

function seriesOf(date) {
  const start = moment(date).tz(TZ).startOf('year'), yy = start.format('YY');
  return { id: 'sale:' + yy, start: 'S/' + yy + '/', from: start.toDate(), to: start.clone().add(1, 'year').toDate() };
}
const format = (s, n) => s.start + String(n).padStart(4, '0');

// Take the next number for real
async function take() {
  const Counter = mongoose.model('ReceiptCounter'), s = seriesOf(now.date());
  if (!(await Counter.exists({ _id: s.id }))) {
    // First one of the year: leave room for the sales of this year that have no number yet
    const seq = await Sale.countDocuments({ createdAt: { $gte: s.from, $lt: s.to } });
    try { await Counter.updateOne({ _id: s.id }, { $setOnInsert: { seq } }, { upsert: true }); }
    catch (e) { if (e.code !== 11000) throw e; }   // someone else made the counter at the same moment
  }
  const c = await Counter.findOneAndUpdate({ _id: s.id }, { $inc: { seq: 1 } }, { new: true }).lean();
  return format(s, c.seq);
}

module.exports = { take, seriesOf, format, now };
