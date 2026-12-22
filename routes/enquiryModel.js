// =====================================================================
//  Missed enquiries: a customer asked for something but did not take it
//  (item not in stock, price too high, deposit, terms, went elsewhere…).
//  Kept so the business can see what it loses and why, and follow up.
// =====================================================================
const mongoose = require('mongoose');
const nameCase = require('./nameCase');

// Why the customer did not take it. Keys are stored; labels are shown.
const REASONS = [
  { key: 'not_available', label: 'Item not available', icon: 'fa-box-open' },
  { key: 'short_qty', label: 'Not enough quantity', icon: 'fa-layer-group' },
  { key: 'price', label: 'Price too high', icon: 'fa-indian-rupee-sign' },
  { key: 'deposit', label: 'Security deposit too high', icon: 'fa-vault' },
  { key: 'terms', label: 'Minimum days / terms', icon: 'fa-file-contract' },
  { key: 'transport', label: 'Transport cost / no vehicle', icon: 'fa-truck' },
  { key: 'competitor', label: 'Went to another shop', icon: 'fa-store' },
  { key: 'just_asking', label: 'Only asking rates', icon: 'fa-comment-dots' },
  { key: 'other', label: 'Other', icon: 'fa-ellipsis' }
];

const STATUSES = [
  { key: 'open', label: 'Open' },             // may still come; follow up
  { key: 'won', label: 'Came back' },         // took it later (rent or sale)
  { key: 'lost', label: 'Lost' }              // gone for good
];

const itemSchema = new mongoose.Schema({
  name: { type: String, set: nameCase.itemNameCase, trim: true },   // saved as the item list's name when it is a known item
  qty: { type: Number, min: 0 },
  ourRate: { type: Number, min: 0 },          // rate we told them
  wantedRate: { type: Number, min: 0 }        // rate they wanted / were offered elsewhere
}, { _id: false });

const lostEnquirySchema = new mongoose.Schema({
  at: { type: Date, default: Date.now, index: true },   // when they asked (real time)
  name: { type: String, set: nameCase, trim: true },
  phone: { type: String, trim: true },
  site: { type: String, trim: true },                   // area / site, optional
  items: [itemSchema],
  reasons: [{ type: String, enum: REASONS.map(r => r.key) }],
  note: { type: String, trim: true },
  followUpOn: { type: Date },                           // day to call back, optional
  status: { type: String, enum: STATUSES.map(s => s.key), default: 'open', index: true },
  statusAt: { type: Date },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

const LostEnquiry = mongoose.model('LostEnquiry', lostEnquirySchema);

module.exports = { LostEnquiry, REASONS, STATUSES };
