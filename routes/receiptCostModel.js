// Our own costs on a receipt: money WE spend on the job that the customer does not pay
// (scaffolding fitting by a subcontractor, transport we bear, labour…). Never on the bill.
// When paid, a money-out entry is made so cash flow and cash in hand stay right; that entry
// is not linked to the receipt, so the receipt's security / advance is not touched.
const mongoose = require('mongoose');
const nameCase = require('./nameCase');

const KINDS = [
  { key: 'subcontract', label: 'Subcontractor (fitting / removing)', money: 'Staff & Labour Payments', icon: 'fa-helmet-safety' },
  { key: 'labour', label: 'Our labour', money: 'Staff & Labour Payments', icon: 'fa-person-digging' },
  { key: 'transport', label: 'Transport', money: 'Other', icon: 'fa-truck' },
  { key: 'other', label: 'Other', money: 'Other', icon: 'fa-ellipsis' }
];

const receiptCostSchema = new mongoose.Schema({
  receipt: { type: mongoose.Schema.Types.ObjectId, ref: 'ttreceipt', required: true, index: true },
  kind: { type: String, enum: KINDS.map(k => k.key), default: 'subcontract' },
  paidTo: { type: String, set: nameCase, trim: true },     // subcontractor / person
  amount: { type: Number, min: 0, required: true },
  note: { type: String, trim: true },
  day: { type: Date },                                     // work day, India date stored as UTC midnight (like receipt dates)
  status: { type: String, enum: ['paid', 'due', 'outside'], default: 'paid', index: true },   // outside = already in money entries
  mode: { type: String, enum: ['cash', 'paytm', ''] },
  money: { type: mongoose.Schema.Types.ObjectId, ref: 'moneyinandout' },   // the money-out entry we made
  paidAt: { type: Date },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

const ReceiptCost = mongoose.model('ReceiptCost', receiptCostSchema);

module.exports = { ReceiptCost, KINDS };
