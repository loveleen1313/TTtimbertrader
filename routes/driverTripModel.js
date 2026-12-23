// Money we owe a driver that is not on any customer's bill: an old balance, or a trip we pay ourselves.
// Fares that customers pay are kept on the charge itself (additionalcharges.driver / fare).
const mongoose = require('mongoose');

const driverTripSchema = new mongoose.Schema({
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'transport', required: true, index: true },
  amount: { type: Number, required: true, min: 0 },
  cost: { type: Number },          // what the customer paid for the trip (our own vehicle); amount is the driver's part of it
  collected: { type: Boolean },   // the customer paid the driver: he has our part of it with him
  note: { type: String, trim: true, maxlength: 200 },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.models.DriverTrip || mongoose.model('DriverTrip', driverTripSchema);
