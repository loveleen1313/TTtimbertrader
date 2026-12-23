const mongoose = require('mongoose');

const transportSchema = new mongoose.Schema({
  name: {
    type: String,
    set: require('./nameCase'),
  },
  phoneNumber: {
    type: Number,
  },
  plateNumber: {
    type: String,
  },
  // rickshaw, auto, tractor… Empty = read from the name (routes/transportKinds.js)
  kind: {
    type: String,
  },
  // Our own vehicle with a driver who gets a part of each fare: 3 = one third, 2 = half, 0 = nothing.
  // Without ours the driver gets the whole fare. Petrol and service of our vehicle are our expense.
  ours: { type: Boolean },
  part: { type: Number },
  // The same person on the Labour page: money given there from that moment counts in the driver's account too
  worker: { type: mongoose.Schema.Types.ObjectId, ref: 'Labour' },
  workerSince: { type: Date },
});

const transport = mongoose.model('transport', transportSchema);

module.exports = transport;