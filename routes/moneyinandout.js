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
});

const moneyinandout = mongoose.model('moneyinandout', moneyinandoutSchema);

module.exports = moneyinandout;
