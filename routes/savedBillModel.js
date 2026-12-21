// A finalised bill, kept exactly as it looked when it was saved.
//  The GST bill page can be edited in the browser before printing (items, dates,
//  IGST, terms) and works some numbers out from today's date, so re-making it later would
//  not give the same bill. "Finalise & Save" therefore stores the finished page itself (html).
//  Saving the same receipt again makes a new version with the SAME bill number; older versions are kept.
//
//  GST bill numbers (given only when a bill is first finalised, never before):
//    December 2026     continues the old series:  GST/TT/0047, GST/TT/0048 …  (last used before: 0046)
//    January 2027 on   a new count every month:    TT/GST/JAN/1, TT/GST/JAN/2 … TT/GST/FEB/1 …
//  The month is the month the bill is finalised in (India time).
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const { ObjectId } = mongoose.Schema.Types;
const TZ = 'Asia/Kolkata';

// ---------- numbering rules ----------
const OLD_SERIES_MONTH = '2026-12';   // the month that continues the old GST/TT/00xx series
const OLD_SERIES_LAST = 46;           // GST/TT/0046 was the last bill made before this
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const monthOf = (date) => moment(date || new Date()).tz(TZ).format('YYYY-MM');
function formatBillNo(month, seq) {
  if (month <= OLD_SERIES_MONTH) return 'GST/TT/' + String(seq).padStart(4, '0');
  return 'TT/GST/' + MONTHS[Number(month.slice(5, 7)) - 1] + '/' + seq;
}
const startOf = month => (month === OLD_SERIES_MONTH ? OLD_SERIES_LAST : 0);

// One counter per month: { _id: 'gst:2027-01', seq: <last number given> }
const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false });
const BillCounter = mongoose.models.BillCounter || mongoose.model('BillCounter', counterSchema, 'billcounters');

// The number the next finalised bill would get (for showing on the page; not reserved)
async function peekNextBillNo(date) {
  const month = monthOf(date);
  const c = await BillCounter.findById('gst:' + month).lean();
  return formatBillNo(month, (c ? c.seq : startOf(month)) + 1);
}

// Take the next number for real. Atomic, so two people finalising together get different numbers.
async function takeNextBillNo(date) {
  const month = monthOf(date);
  const _id = 'gst:' + month;
  try { await BillCounter.updateOne({ _id }, { $setOnInsert: { seq: startOf(month) } }, { upsert: true }); }
  catch (e) { if (e.code !== 11000) throw e; }   // someone else created it at the same moment: fine
  const c = await BillCounter.findOneAndUpdate({ _id }, { $inc: { seq: 1 } }, { new: true }).lean();
  return { billNo: formatBillNo(month, c.seq), billSeq: c.seq, billMonth: month };
}

// ---------- saved bill ----------
const savedBillSchema = new mongoose.Schema({
  receipt: { type: ObjectId, ref: 'ttreceipt', required: true },
  kind: { type: String, enum: ['gst'], default: 'gst' },
  billNo: { type: String, trim: true, maxlength: 80 },        // e.g. GST/TT/0047 or TT/GST/JAN/1
  billMonth: { type: String },                                // 'YYYY-MM' the number belongs to
  billSeq: { type: Number },                                  // the running number within that series
  version: { type: Number, default: 1 },                      // 1, 2, 3 … per receipt and kind
  total: { type: Number },                                    // grand total read from the bill
  clientName: { type: String, trim: true, maxlength: 200 },
  html: { type: String, required: true },                     // the finished page, scripts removed
  savedBy: { type: ObjectId, ref: 'User' },
  savedByName: { type: String, trim: true, maxlength: 120 },
}, { timestamps: true });

savedBillSchema.index({ receipt: 1, kind: 1, version: -1 });
savedBillSchema.index({ createdAt: -1 });
savedBillSchema.index({ billMonth: 1, createdAt: -1 });
// A bill number belongs to one receipt only (its versions share it)
savedBillSchema.index({ kind: 1, billNo: 1, version: 1 }, { unique: true, partialFilterExpression: { billSeq: { $exists: true } } });

const SavedBill = mongoose.models.SavedBill || mongoose.model('SavedBill', savedBillSchema);
module.exports = SavedBill;
module.exports.peekNextBillNo = peekNextBillNo;
module.exports.takeNextBillNo = takeNextBillNo;
module.exports.formatBillNo = formatBillNo;
module.exports.monthOf = monthOf;
