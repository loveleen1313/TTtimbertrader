const mongoose = require('mongoose');

const moneyinandoutSchema = new mongoose.Schema({
  inandout: {
    type: Number,
    
  },
  amount: {
    type: Number,
    
  },
  Dateandtimeinandout: {
    type: Date,
    index: true, // date-range lookups (money page, dashboard)
  },
  comment: {
    type: String, 
  },
  modeofpayment : {
    type: String, 
  },
transactionType: {
  type: String,
  enum: [
    'Rent',
    'Business Sale',
    'Staff & Labour Payments',
    'Material Buy',
    'Other'
  ]
},

  receipt : {
    type : mongoose.Schema.Types.ObjectId,
    ref: 'ttreceipt',
  },

  // Set on payments to a worker (labour page): who, and what kind of payment
  labour: { type: mongoose.Schema.Types.ObjectId, ref: 'Labour' },
  labourKind: { type: String, enum: ['advance', 'salary', 'bonus'] },

  // Money given to a driver (or given back by him), with the charge it was paid for; and petrol, service… of our own vehicle (routes/charges.js)
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'transport' },
  charge: { type: mongoose.Schema.Types.ObjectId, ref: 'additionalcharges' },
  vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'transport' },

  // Who entered it, and when it was entered (set automatically for new entries).
  // Used by the "Cash with people" page to work out how much cash each person holds.
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  enteredAt: { type: Date },
});
moneyinandoutSchema.index({ by: 1, enteredAt: 1 });
moneyinandoutSchema.index({ driver: 1 }, { sparse: true });
moneyinandoutSchema.index({ charge: 1 }, { sparse: true });
moneyinandoutSchema.index({ vehicle: 1 }, { sparse: true });

// Stamp the logged-in person on every new entry, whichever page it was made from
const currentUser = require('./currentUser');
function stamp(doc) {
  if (!doc) return;
  if (!doc.by) { const u = currentUser.userId(); if (u) doc.by = u; }
  if (!doc.enteredAt) doc.enteredAt = new Date();
}
moneyinandoutSchema.pre('save', function () { if (this.isNew) stamp(this); });
moneyinandoutSchema.pre('insertMany', function (next, docs) {
  (Array.isArray(docs) ? docs : [docs]).forEach(stamp);
  next();
});

const moneyinandout = mongoose.model('moneyinandout', moneyinandoutSchema);

module.exports = moneyinandout;
