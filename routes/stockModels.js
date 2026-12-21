// Godowns and stock kept in them.
//  Godown    – a store (4 of them). Each receipt says which godown its material left from,
//              and returns go back to that same godown.
//  StockMove – changes to what a godown owns, entered by hand:
//              opening stock, purchase, transfer to another godown, damaged / lost, sold,
//              or a correction after a physical count.
//  Material out on rent is NOT entered here: it is worked out from the open receipts.
const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;

const godownSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60, set: require('./nameCase') },
  place: { type: String, trim: true, maxlength: 120 },
  active: { type: Boolean, default: true },
  order: { type: Number, default: 0 },
}, { timestamps: true });

const KINDS = {
  opening: { label: 'Opening stock', sign: +1 },
  purchase: { label: 'Purchase', sign: +1 },
  transfer: { label: 'Transfer', sign: 0 },       // −qty from godown, +qty to toGodown
  damage: { label: 'Damaged / lost', sign: -1 },
  sold: { label: 'Sold', sign: -1 },
  adjust: { label: 'Count correction', sign: 0 }, // qty is signed (+ found, − missing)
};

const stockMoveSchema = new mongoose.Schema({
  key: { type: String, required: true, index: true },   // cleaned-up item name (see stockCalc.keyOf)
  name: { type: String, required: true, trim: true, maxlength: 80 },
  kind: { type: String, enum: Object.keys(KINDS), required: true },
  godown: { type: ObjectId, ref: 'Godown', required: true },
  toGodown: { type: ObjectId, ref: 'Godown' },
  qty: { type: Number, required: true },
  note: { type: String, trim: true, maxlength: 200 },
  by: { type: ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = {
  Godown: mongoose.models.Godown || mongoose.model('Godown', godownSchema),
  StockMove: mongoose.models.StockMove || mongoose.model('StockMove', stockMoveSchema),
  KINDS,
};
