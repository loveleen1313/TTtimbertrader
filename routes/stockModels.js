// Godowns and stock kept in them.
//  Godown    – a store (4 of them). Each receipt says which godown its material left from,
//              and returns go back to that same godown.
//  StockMove – what is entered by hand, one total for all godowns together:
//              a count (the pieces seen in the shop), and what no bill tells: broken or lost, found again,
//              came in or went out without a bill.
//  Rent, sales and purchases are NOT entered here: they are read from their own bills (stockNow.js).
const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;

const godownSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60, set: require('./nameCase') },
  place: { type: String, trim: true, maxlength: 120 },
  active: { type: Boolean, default: true },
  order: { type: Number, default: 0 },
}, { timestamps: true });

const KINDS = {
  count: { label: 'Counted' },                                 // qty = seen in the shop + with customers then + on Dropbox receipts then
  damage: { label: 'Broken or lost', form: true },             // taken out of the stock
  adjust: { label: 'Found again', form: true },                // put back (an old entry with a minus takes out)
  purchase: { label: 'Came in without a bill', form: true },
  sold: { label: 'Went out without a bill', form: true },
  opening: { label: 'Opening stock' }, transfer: { label: 'Transfer' },   // no longer entered
};

const stockMoveSchema = new mongoose.Schema({
  key: { type: String, required: true, index: true },   // cleaned-up item name (see stockCalc.keyOf)
  name: { type: String, required: true, trim: true, maxlength: 80 },
  kind: { type: String, enum: Object.keys(KINDS), required: true },
  godown: { type: ObjectId, ref: 'Godown' },            // not asked any more: one total for all godowns
  toGodown: { type: ObjectId, ref: 'Godown' },
  qty: { type: Number, required: true },
  shop: { type: Number },       // count: pieces seen in the shop
  rent: { type: Number },       // count: pieces with customers at that moment
  parked: { type: Number },     // count: pieces on Dropbox receipts at that moment (not written before 29 Dec 2026: they are in rent)
  expected: { type: Number },   // count: what the software had for the shop (empty at the first count)
  note: { type: String, trim: true, maxlength: 200 },
  by: { type: ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = {
  Godown: mongoose.models.Godown || mongoose.model('Godown', godownSchema),
  StockMove: mongoose.models.StockMove || mongoose.model('StockMove', stockMoveSchema),
  KINDS,
};
