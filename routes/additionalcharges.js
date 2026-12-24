const mongoose = require('mongoose');
const nameCase = require('./nameCase');

const additionalchargesSchema = new mongoose.Schema({
    additionalchargesName: {
    type: String,
    set: nameCase,
  },
  additionalchargesCost: {
    type: Number,
  },
  
  recieptt: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'reciept', 
  },
 salett: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'reciept', 
  },

  // Since Dec 2026 (see routes/charges.js). Older charges have none of these.
  kind: { type: String, enum: ['transport', 'labour', 'item', 'due', 'other'] },
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'transport', index: true },   // who drove; empty = not written
  fare: { type: Number },          // what the driver gets (usually the same as the customer pays)
  got: { type: String, enum: ['got', 'site', 'bill'] },   // the customer's fare: received already, the driver takes it at the site, or it comes with the bill (only a note for the slip)
  own: { type: Boolean },          // our own vehicle: nobody is paid
  qty: { type: Number },           // pieces, for an item
  item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item' },   // set when the pieces were taken out of its stock
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  addedAt: { type: Date },
});

const additionalcharges = mongoose.model('additionalcharges', additionalchargesSchema); // Fix the schema name here

module.exports = additionalcharges;
