// One bill for several receipts of the same person: only the list of receipts is kept here.
// The receipts themselves are never changed, so deleting this record brings the separate bills back.
const mongoose = require('mongoose');

const jointBillSchema = new mongoose.Schema({
  receipts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ttreceipt' }],
  numbers: [String],        // TT numbers when linked, to name a receipt that was deleted later
  name: String,
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });
jointBillSchema.index({ receipts: 1 }, { unique: true });   // a receipt can be on one joint bill only

module.exports = mongoose.model('jointbill', jointBillSchema);
