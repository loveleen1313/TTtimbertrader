// A quotation: rates given to a customer before any receipt is made (pages: routes/quotationRoutes.js).
const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
  name: { type: String, required: true },
  detail: { type: String, default: '' },        // size, colour, anything short
  qty: { type: Number, default: 0 },            // 0: only the rate is given
  unit: { type: String, default: 'pd' },        // a key of UNITS in public/javascripts/quote-calc.js
  rate: { type: Number, required: true },
  a: { type: Number, default: 0 },              // rate by sq ft: one piece is a ft × b ft (or b inch)
  b: { type: Number, default: 0 },
  inch: { type: Boolean, default: false }
}, { _id: false });

const quotationSchema = new mongoose.Schema({
  quotationNo: { type: String, unique: true },  // Q/26/0001
  key: { type: String, index: true },           // made by the open form: the same form sent twice is saved once
  date: { type: Date, required: true },         // the day only, 00:00 UTC
  name: { type: String, required: true },
  phone: { type: String, default: '' },
  address: { type: String, default: '' },
  subject: { type: String, default: '' },
  items: [itemSchema],
  amounts: { type: Boolean, default: false },   // also print the amount of each line and the total
  gst: { type: Boolean, default: false },       // add 18% GST under the total
  deposit: { type: Number, default: 0 },
  cheque: { type: String, default: '' },        // "1 blank cheque"
  terms: [String],
  gstNo: { type: Boolean, default: true },      // our GST number on top
  status: { type: String, enum: ['waiting', 'yes', 'no'], default: 'waiting' },
  hidden: { type: Boolean, default: false },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'user' }
}, { timestamps: true });

module.exports = mongoose.models.Quotation || mongoose.model('Quotation', quotationSchema);
