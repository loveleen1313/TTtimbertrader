const mongoose = require("mongoose"); // just mongoose
const nameCase = require("./nameCase");


const clientSchema = new mongoose.Schema({
  clientName: {
    type: String,
    required: true,
    set: nameCase,
  },
  phone: {
    type: String,
  },
  address: {
    type: String,
    required: true,
  },
  // The same address in parts, when it was written in the 3 boxes (routes/address.js)
  addr: {
    house: String,
    near: String,
    area: String,
  },
  Proffession: {
    type: String,
  },
  comment: {
    type: String,
  },
  worksWith: {
    type: String,
  },
  dontknow: {
    type: String,
  },
  clientsite: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Clientsite",
    },
  ],
  receiptinit: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "receipt",
    },
  ],
});

const Client = mongoose.model("Client", clientSchema);

module.exports = Client;
