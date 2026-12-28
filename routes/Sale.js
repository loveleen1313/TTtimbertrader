const mongoose = require('mongoose');
const nameCase = require('./nameCase');

const saleSchema = new mongoose.Schema({
  saleNo: { type: String },   // S/26/1263, see saleNumber.js
  name: { type: String, default: "Cash", set: nameCase },
  address: { type: String },
  phone: { type: String },
  date: { type: Date, default: Date.now }, 
  gstNumber: { type: String, default: "" },
  items: [{
    itemName: { type: String, set: nameCase.itemNameCase },
    quantity: { type: Number },
    price: { type: Number }
  }],
  additionalcharges:[ {   
      type: mongoose.Schema.Types.ObjectId,
      ref: 'additionalcharges', 
    }],
      moneyreceipt:[ {
        
        type: mongoose.Schema.Types.ObjectId,
        ref: 'moneyinandout', 
      }],
}, { timestamps: true });

module.exports = mongoose.model('Sale', saleSchema);

