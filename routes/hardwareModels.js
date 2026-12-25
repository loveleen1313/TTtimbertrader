// TT Hardware: the new shop (selling only, no udhaar: every bill is paid in full). Its own collections, kept apart from
// TT Construction's money, stock and receipts. Only the logins in routes/access.js see it.
const mongoose = require('mongoose');
const nameCase = require('./nameCase');
const { Schema } = mongoose;
const Id = Schema.Types.ObjectId;

const UNITS = ['pcs', 'kg', 'g', 'm', 'ft', 'litre', 'ml', 'box', 'pkt', 'set', 'pair', 'roll', 'bag', 'sheet', 'dozen', 'bundle'];
const GST_RATES = [0, 5, 12, 18, 28];
const MODES = { cash: 'Cash', upi: 'UPI', bank: 'Bank' };   // no udhaar at TT Hardware: bills are paid in full
// kinds of money entries; dir in = money came in, out = money went out
const MONEY_KINDS = {
  sale: { dir: 'in', label: 'Sale' },
  refund: { dir: 'out', label: 'Refund (bill cancelled)' },
  supplier: { dir: 'out', label: 'Paid to supplier' },
  expense: { dir: 'out', label: 'Shop expense' },
  owner_in: { dir: 'in', label: 'Money put in by owner' },
  owner_out: { dir: 'out', label: 'Money taken out by owner' },
  other_in: { dir: 'in', label: 'Other money in' }
};
const EXPENSE_TYPES = ['Rent', 'Salary', 'Electricity', 'Transport', 'Shop setup', 'Tea & snacks', 'Other'];

const rawKey = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Item names: "Capital first letter" like the rest of the software, but short codes typed in
// capitals stay (PVC, CPVC, MCB, SH) and units stay small (1kg, 20mm, 500 ml).
const UNIT_WORD = /^\d*(\.\d+)?(kg|g|gm|mm|cm|m|ft|inch|ml|l|ltr)$/i;
function hwNameCase(v) {
  if (typeof v !== 'string') return v;
  return v.replace(/\s+/g, ' ').trim().split(' ').map(w => {
    if (UNIT_WORD.test(w)) return w.toLowerCase();
    if (/^[A-Z0-9&\-\/.]{2,5}$/.test(w) && /[A-Z]/.test(w)) return w;
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }).join(' ');
}

const item = new Schema({
  name: { type: String, set: hwNameCase, trim: true, required: true },
  key: { type: String, unique: true },                  // name without spaces/case, so "Wall Putty" = "wall  putty"
  category: { type: String, set: nameCase, trim: true },
  unit: { type: String, default: 'pcs' },
  buyPrice: { type: Number, default: 0 },               // last purchase price per unit
  sellPrice: { type: Number, default: 0 },              // what the customer pays per unit (GST included)
  gstRate: { type: Number, default: 18 },
  hsn: { type: String, trim: true },
  stock: { type: Number, default: 0 },
  lowAt: { type: Number, default: 0 },                  // warn when stock is at or below this
  active: { type: Boolean, default: true },
  by: { type: Id, ref: 'User' }
}, { timestamps: true });
item.pre('validate', function () { this.key = rawKey(this.name); });

const supplier = new Schema({
  name: { type: String, set: nameCase, trim: true, required: true },
  key: { type: String, unique: true },
  phone: { type: String, trim: true },
  gstin: { type: String, trim: true, uppercase: true },
  note: { type: String, trim: true },
  by: { type: Id, ref: 'User' }
}, { timestamps: true });
supplier.pre('validate', function () { this.key = rawKey(this.name); });

const line = new Schema({
  item: { type: Id, ref: 'HwItem' },
  name: String, unit: String,
  qty: Number, rate: Number,       // rate per unit; for sales GST is included in it
  gstRate: Number, hsn: String,
  cost: Number                     // sales only: buy price per unit at the time of the sale (for profit)
}, { _id: false });

const sale = new Schema({
  no: { type: Number, unique: true },
  at: { type: Date, required: true, index: true },
  customer: { type: String, set: nameCase, trim: true },
  phone: { type: String, trim: true },
  custGstin: { type: String, trim: true, uppercase: true },
  gstBill: { type: Boolean, default: false },
  lines: [line],
  discount: { type: Number, default: 0 },
  total: Number,                   // after discount, GST included
  paid: { type: Number, default: 0 },    // always the full total (no udhaar)
  mode: { type: String, enum: ['cash', 'upi', 'bank'], default: 'cash' },   // how the customer paid
  note: { type: String, trim: true },
  cancelled: { type: Boolean, default: false },
  cancelledAt: Date,
  by: { type: Id, ref: 'User' }
}, { timestamps: true });

const purchase = new Schema({
  at: { type: Date, required: true, index: true },
  supplier: { type: Id, ref: 'HwSupplier', index: true },
  supplierName: String,
  billNo: { type: String, trim: true },
  lines: [line],
  extra: { type: Number, default: 0 },   // transport, loading … on this bill
  total: Number,
  note: { type: String, trim: true },
  cancelled: { type: Boolean, default: false },
  by: { type: Id, ref: 'User' }
}, { timestamps: true });

const money = new Schema({
  at: { type: Date, required: true, index: true },
  dir: { type: String, enum: ['in', 'out'], required: true },
  kind: { type: String, enum: Object.keys(MONEY_KINDS), required: true },
  amount: { type: Number, required: true, min: 0 },
  mode: { type: String, enum: ['cash', 'upi', 'bank'], default: 'cash' },
  sale: { type: Id, ref: 'HwSale', index: true },
  supplier: { type: Id, ref: 'HwSupplier', index: true },
  purchase: { type: Id, ref: 'HwPurchase' },
  expenseType: String,
  note: { type: String, trim: true },
  by: { type: Id, ref: 'User' }
}, { timestamps: true });

const counter = new Schema({ _id: String, seq: Number });

// Answers on the suggested items page. _id = the id in routes/hardwareSuggestions.js
const plan = new Schema({
  _id: String,
  status: { type: String, enum: ['', 'yes', 'no'], default: '' },
  qty: Number, price: Number,      // empty = still Claude's guess
  by: { type: Id, ref: 'User' }
}, { timestamps: true });

// What an item costs at different shops (page /hardware/prices): every price told to us is kept
const price = new Schema({
  item: { type: String, set: hwNameCase, trim: true, required: true },
  key: { type: String, index: true },                   // rawKey(item) + unit: the same thing in the same measure
  unit: { type: String, default: 'pcs' },
  shop: { type: String, set: nameCase, trim: true, required: true },
  shopKey: String,
  phone: { type: String, trim: true },
  price: { type: Number, required: true, min: 0 },      // as the shop said it
  gst: { type: Number, default: 0 },                    // GST % that comes on top of it (0 = included in the price)
  note: { type: String, trim: true },                   // brand, quality, smallest quantity…
  by: { type: Id, ref: 'User' }
}, { timestamps: true });
price.pre('validate', function () { this.key = rawKey(this.item) + '|' + this.unit; this.shopKey = rawKey(this.shop); });

// Items still to ask the rate of (list on /hardware/prices). A saved price ticks the item off by itself.
const ask = new Schema({
  item: { type: String, set: hwNameCase, trim: true, required: true },
  key: { type: String, unique: true },                  // rawKey(item): one line for each item
  unit: { type: String, default: 'pcs' },
  note: { type: String, trim: true },                   // what to ask: brand, how many in the box…
  order: { type: Number, default: 1000 },               // small = ask first
  by: { type: Id, ref: 'User' }
}, { timestamps: true });
ask.pre('validate', function () { this.key = rawKey(this.item); });

// One small photo for each item (made small by the browser before it is sent)
const photo = new Schema({
  _id: String,                                         // rawKey(item)
  jpg: { type: Buffer, required: true },
  by: { type: Id, ref: 'User' }
}, { timestamps: true });

const shop = new Schema({
  _id: { type: String, default: 'shop' },
  name: { type: String, default: 'TT Hardware' },
  tagline: { type: String, default: '' },
  address: String, phone: String, gstin: String,
  billFooter: { type: String, default: 'Thank you! Goods once sold will be exchanged only with the bill.' }
}, { timestamps: true });

module.exports = {
  HwItem: mongoose.model('HwItem', item),
  HwPlan: mongoose.model('HwPlan', plan),
  HwSupplier: mongoose.model('HwSupplier', supplier),
  HwSale: mongoose.model('HwSale', sale),
  HwPurchase: mongoose.model('HwPurchase', purchase),
  HwMoney: mongoose.model('HwMoney', money),
  HwCounter: mongoose.model('HwCounter', counter),
  HwShop: mongoose.model('HwShop', shop),
  HwPrice: mongoose.model('HwPrice', price),
  HwPhoto: mongoose.model('HwPhoto', photo),
  HwAsk: mongoose.model('HwAsk', ask),
  UNITS, GST_RATES, MODES, MONEY_KINDS, EXPENSE_TYPES, rawKey
};
