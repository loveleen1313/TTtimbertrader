// Cash kept by people at the counter.
//  CashMove  – cash handed from one person to another, or to / from the bank
//              (from or to left empty = the bank, or home when place is 'home'). It does not change the business total.
//  CashCount – a person's cash counted by hand. The counted amount becomes their new
//              starting point; the difference from what the app expected is kept.
const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;

const cashMoveSchema = new mongoose.Schema({
  from: { type: ObjectId, ref: 'User' },     // empty = bank
  to: { type: ObjectId, ref: 'User' },       // empty = bank
  amount: { type: Number, required: true, min: 0.01 },
  note: { type: String, trim: true, maxlength: 200 },
  by: { type: ObjectId, ref: 'User' },       // who recorded it
  place: { type: String, enum: ['home'] },   // the empty side is home, not the bank
  kind: { type: String, enum: ['open', 'close'] },   // opening cash of the day / all cash given back when leaving
}, { timestamps: true });
cashMoveSchema.index({ from: 1, createdAt: 1 });
cashMoveSchema.index({ to: 1, createdAt: 1 });

const cashCountSchema = new mongoose.Schema({
  person: { type: ObjectId, ref: 'User', required: true },
  counted: { type: Number, required: true, min: 0 },
  expected: { type: Number, required: true },
  note: { type: String, trim: true, maxlength: 200 },
  by: { type: ObjectId, ref: 'User' },
  // Closing of the day: what the person gave back, saved together with its hand-over.
  // Then counted = 0 and expected = what should still be left (so counted − expected = extra or short, as in any count).
  handed: Number,
  move: { type: ObjectId, ref: 'CashMove' },
}, { timestamps: true });
cashCountSchema.index({ person: 1, createdAt: -1 });

module.exports = {
  CashMove: mongoose.models.CashMove || mongoose.model('CashMove', cashMoveSchema),
  CashCount: mongoose.models.CashCount || mongoose.model('CashCount', cashCountSchema),
};
