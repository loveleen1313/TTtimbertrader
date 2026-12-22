// Receipt numbers.
//   until 31 December 2026   the old series goes on:      TT/7274, TT/7275 …
//   from 1 January 2027      a new count every year:      TT/27/0001, TT/27/0002 … then TT/28/0001 …
// The number is given when the receipt is SAVED (India date of that moment), from one counter, so two
// people saving together never get the same number. Old receipts keep their numbers.
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const ttreceipt = require('./reciept');

const FIRST_YEAR = 2027;   // the first year with the year in the number

// One counter per series: { _id: 'receipt:27', seq: <last number given> }
const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false });
const ReceiptCounter = mongoose.models.ReceiptCounter || mongoose.model('ReceiptCounter', counterSchema, 'receiptcounters');

function seriesOf(date) {
  const year = moment(date).tz('Asia/Kolkata').year();
  if (year < FIRST_YEAR) return { id: 'receipt:old', start: 'TT/', rx: /^TT\/(\d+)$/ };
  const yy = String(year).slice(-2);
  return { id: 'receipt:' + yy, start: 'TT/' + yy + '/', rx: new RegExp('^TT/' + yy + '/(\\d+)$') };
}
const format = (s, n) => s.start + String(n).padStart(4, '0');

// The highest number already on a receipt of this series (looks at the newest ones, compared as numbers:
// as words, TT/9999 would count as bigger than TT/10000)
async function highest(s) {
  const last = await ttreceipt.find({ receiptChallannumber: s.rx }).sort({ _id: -1 }).limit(300).select('receiptChallannumber').lean();
  return last.reduce((m, r) => Math.max(m, Number(r.receiptChallannumber.match(s.rx)[1])), 0);
}

const now = { date: () => new Date() };   // tests put another date here

// The number the next receipt would get (to show on the page; not reserved)
async function peek() {
  const s = seriesOf(now.date());
  const [c, top] = await Promise.all([ReceiptCounter.findById(s.id).lean(), highest(s)]);
  return format(s, Math.max(c ? c.seq : 0, top) + 1);
}

// Take the next number for real
async function take() {
  const s = seriesOf(now.date());
  const top = await highest(s);
  const raise = () => ReceiptCounter.updateOne({ _id: s.id }, { $max: { seq: top } }, { upsert: true });
  try { await raise(); }
  catch (e) { if (e.code !== 11000) throw e; await raise(); }   // someone else made the counter at the same moment
  const c = await ReceiptCounter.findOneAndUpdate({ _id: s.id }, { $inc: { seq: 1 } }, { new: true }).lean();
  return format(s, c.seq);
}

// What someone may mean when they type a number in the search:
// "7107" -> TT/7107 and TT/27/7107 …   "27/412" or "TT/27/0412" -> TT/27/0412
function typed(q) {
  const t = String(q || '').trim();
  let m = t.match(/^(tt)?[\s\/-]*(\d{2})[\s\/-]+(\d{1,5})$/i);
  if (m && Number(m[2]) >= FIRST_YEAR % 100) return { tt: !!m[1] || /[\/-]/.test(t), list: ['TT/' + m[2] + '/' + m[3].padStart(4, '0')] };
  m = t.match(/^(tt)?[\s\/-]*(\d{1,6})$/i);
  if (!m || (!m[1] && m[2].length < 3)) return null;
  const n = m[2].padStart(4, '0'), list = ['TT/' + n], thisYear = moment(now.date()).tz('Asia/Kolkata').year();
  for (let y = FIRST_YEAR; y <= thisYear; y++) list.push('TT/' + String(y).slice(-2) + '/' + n);
  return { tt: !!m[1], list };
}

module.exports = { peek, take, typed, now };
