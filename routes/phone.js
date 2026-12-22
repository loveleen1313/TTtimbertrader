const mongoose = require('mongoose');

const phoneSchema = new mongoose.Schema({
  phonetalk: String,
  date: Date,
  nextCall: String,   // '2026-12-25': call again on this day (Call today page)
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
 receipt: {
  type: mongoose.Schema.Types.ObjectId,
  ref: 'ttreceipt',
}

});

module.exports = mongoose.model('phone', phoneSchema);


