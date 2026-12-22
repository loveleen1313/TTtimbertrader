// To buy: material the business needs to buy, noted whenever someone remembers it.
const mongoose = require('mongoose');
const nameCase = require('./nameCase');

const buyNeedSchema = new mongoose.Schema({
  name: { type: String, set: nameCase.itemNameCase, trim: true, required: true },
  qty: { type: Number, min: 0 },
  note: { type: String, trim: true },
  urgent: { type: Boolean, default: false },
  done: { type: Boolean, default: false, index: true },   // bought
  doneAt: { type: Date },
  doneBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('BuyNeed', buyNeedSchema);
