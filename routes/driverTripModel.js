// A driver's trip that is not on any customer's bill: an old balance, a trip we pay ourselves, or a fare
// of a receipt that the driver takes at the site and keeps (receipt is set).
// Fares that customers pay are kept on the charge itself (additionalcharges.driver / fare).
const mongoose = require('mongoose');

const driverTripSchema = new mongoose.Schema({
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'transport', index: true },   // empty only on a receipt: another driver, not in the list
  amount: { type: Number, required: true, min: 0 },
  receipt: { type: mongoose.Schema.Types.ObjectId, ref: 'ttreceipt', index: true },
  name: { type: String, trim: true, maxlength: 120 },   // what the bill says when he did not get it and it goes on the bill
  cost: { type: Number },          // what the customer pays for the trip; amount is the driver's part of it (all, or a part when the vehicle is ours)
  collected: { type: Boolean },   // the customer paid the driver: he has our part of it with him
  note: { type: String, trim: true, maxlength: 200 },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.models.DriverTrip || mongoose.model('DriverTrip', driverTripSchema);
