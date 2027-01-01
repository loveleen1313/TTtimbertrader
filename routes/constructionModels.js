// TT Construction company (/construction…): building houses. Its own collections (Cn…), kept apart from the
// rental business: nothing here goes to its money, stock, receipts or daybook. Only the logins in routes/access.js see it.
// Every date a person types is kept as a plain day, 'YYYY-MM-DD' (India), so no clock can move it.
const mongoose = require('mongoose');
const nameCase = require('./nameCase');
const { Schema } = mongoose;
const Id = Schema.Types.ObjectId;
const who = { type: Id, ref: 'User' };
const day = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };
const str = { type: String, trim: true };
const name = { type: String, set: nameCase, trim: true };
const on = { timestamps: true };

const MODES = { cash: 'Cash', upi: 'UPI', bank: 'Bank' };
const MONEY_KINDS = {
  customer: { dir: 'in', label: 'From customer' },
  supplier: { dir: 'out', label: 'Paid to supplier' },
  worker: { dir: 'out', label: 'Paid to worker' },
  contractor: { dir: 'out', label: 'Paid to contractor' },
  expense: { dir: 'out', label: 'Expense' },
  owner_in: { dir: 'in', label: 'Put in by owner' },
  owner_out: { dir: 'out', label: 'Taken out by owner' },
  other_in: { dir: 'in', label: 'Other money in' }
};
const EXPENSE_TYPES = ['Transport', 'JCB & machine hire', 'Shuttering & scaffolding hire', 'Diesel & petrol', 'Water', 'Electricity', 'Drawings & fees', 'Tools', 'Tea & food', 'Office', 'Other'];
const LEAD_STATUS = { new: 'New', talking: 'Talking', visited: 'Site seen', estimate: 'Estimate given', won: 'Work taken', lost: 'Not taken' };
const SITE_STATUS = { running: 'Running', paused: 'Stopped', finished: 'Finished' };
const TRADES = ['Mason', 'Helper', 'Shuttering', 'Steel fixer', 'Carpenter', 'Painter', 'Plumber', 'Electrician', 'Tiles', 'Supervisor', 'Watchman', 'Other'];
const UNITS = ['bag', 'kg', 'ton', 'piece', 'cubic ft', 'sq ft', 'running ft', 'trolley', 'litre', 'box', 'bundle', 'set'];
const WORK_UNITS = ['sq ft', 'running ft', 'cubic ft', 'kg', 'point', 'piece', 'bathroom', 'day', 'full job'];
const WORKS = ['Plot', 'Foundation', 'Shuttering', 'Steel', 'Slab', 'Brick work', 'Plaster', 'Electric', 'Plumbing', 'Waterproofing', 'Tiles', 'Doors & windows', 'Paint', 'Finished house', 'Papers & drawings'];
const nameKey = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const setting = new Schema({ _id: String, seq: Number, data: Schema.Types.Mixed }, { timestamps: true, minimize: false });   // rate list, counters

const lead = new Schema({
  name, phone: str, place: str, plot: Number, floors: Number, want: str, source: str, note: str,
  status: { type: String, enum: Object.keys(LEAD_STATUS), default: 'new', index: true },
  callOn: day, log: [{ at: { type: Date, default: Date.now }, text: str, by: who }], by: who
}, on);

const qtyLine = { name: str, unit: str, qty: Number, rate: Number };
const estimate = new Schema({
  no: { type: Number, unique: true }, day, name, phone: str, place: str,
  type: str,                                            // key of a package of the rate list; empty: only single works
  floors: [{ _id: false, name: str, area: Number, rate: Number }],
  extras: [{ _id: false, ...qtyLine }],
  discount: { type: Number, default: 0 }, gst: { type: Boolean, default: true }, validDays: { type: Number, default: 30 }, note: str,
  status: { type: String, enum: ['made', 'sent', 'won', 'lost'], default: 'made' },
  lead: { type: Id, ref: 'CnLead' }, site: { type: Id, ref: 'CnSite' }, by: who
}, on);

const site = new Schema({
  name: { ...name, required: true }, customer: name, phone: str, place: str,
  type: str, typeName: str, area: Number, floors: Number,
  contract: { type: Number, default: 0 },               // without GST
  gst: { type: Boolean, default: false },               // GST 18% comes on top of every bill
  start: day, end: day,
  status: { type: String, enum: Object.keys(SITE_STATUS), default: 'running', index: true },
  stages: [{ name: str, amount: Number, done: day }],   // a stage that is done can be asked from the customer
  extras: [{ day, name: str, amount: Number, agreed: Boolean }],   // extra work the customer pays for; agreed: they said yes
  plan: { material: Number, labour: Number, contractors: Number, expenses: Number },   // what we think it will cost us
  pours: [{ day, name: str, kind: { type: String, enum: ['slab', 'column'], default: 'slab' }, cement: { type: String, enum: ['opc', 'ppc'], default: 'ppc' }, wide: Boolean }],   // concreting
  needs: [{ day, text: str, kind: { type: String, enum: ['material', 'work'], default: 'material' }, done: day }],   // needed at the site, things to repair
  checks: [{ _id: false, k: String, day }],             // quality checks that are done: "stage.number" of constructionChecks.js
  estimate: { type: Id, ref: 'CnEstimate' }, note: str, by: who
}, on);

const worker = new Schema({ name: { ...name, required: true }, phone: str, trade: str, wage: { type: Number, default: 0 }, active: { type: Boolean, default: true }, note: str, by: who }, on);

// One worker, one day, one site. The wage is the one of that day, so a later raise does not change old days.
const workDay = new Schema({ worker: { type: Id, ref: 'CnWorker', required: true }, site: { type: Id, ref: 'CnSite', required: true, index: true }, day: { ...day, required: true },
  part: { type: Number, default: 1 }, extraHours: { type: Number, default: 0 }, wage: Number, amount: Number, by: who }, on);
workDay.index({ worker: 1, day: 1, site: 1 }, { unique: true });
workDay.index({ day: 1 });

// Work given to a contractor at a rate; each measurement is a bill of theirs.
const work = new Schema({ site: { type: Id, ref: 'CnSite', required: true, index: true }, name: { ...name, required: true }, phone: str, what: str, unit: str, rate: Number, hold: { type: Number, default: 0 },   // hold: % kept back until the work is finished
  bills: [{ day, qty: Number, amount: Number, note: str }], closed: { type: Boolean, default: false }, by: who }, on);

const supplier = new Schema({ name: { ...name, required: true }, key: { type: String, unique: true }, phone: str, gstin: { ...str, uppercase: true }, note: str, by: who }, on);
supplier.pre('validate', function () { this.key = nameKey(this.name); });

const purchase = new Schema({ day: { ...day, required: true, index: true }, site: { type: Id, ref: 'CnSite', required: true, index: true }, supplier: { type: Id, ref: 'CnSupplier', index: true }, supplierName: str, billNo: str,
  lines: [{ _id: false, key: String, ...qtyLine, name }], extra: { type: Number, default: 0 }, total: Number, note: str, cancelled: { type: Boolean, default: false }, by: who }, on);

// Material used up at a site, or taken from one site to another (its value goes with it)
const use = new Schema({ day, kind: { type: String, enum: ['used', 'moved'], required: true }, site: { type: Id, ref: 'CnSite', required: true, index: true }, toSite: { type: Id, ref: 'CnSite', index: true },
  key: String, name, unit: str, qty: Number, value: { type: Number, default: 0 }, note: str, by: who }, on);

const money = new Schema({
  day: { ...day, required: true, index: true }, dir: { type: String, enum: ['in', 'out'], required: true }, kind: { type: String, enum: Object.keys(MONEY_KINDS), required: true },
  amount: { type: Number, required: true, min: 0 }, mode: { type: String, enum: Object.keys(MODES), default: 'cash' },
  no: Number,                                           // number of the payment receipt (customer's money)
  site: { type: Id, ref: 'CnSite', index: true }, supplier: { type: Id, ref: 'CnSupplier', index: true }, worker: { type: Id, ref: 'CnWorker', index: true }, work: { type: Id, ref: 'CnWork', index: true },
  purchase: { type: Id, ref: 'CnPurchase' }, expenseType: str, note: str, by: who
}, on);

const diary = new Schema({ day: { ...day, required: true }, site: { type: Id, ref: 'CnSite', required: true, index: true }, work: str, text: str, by: who }, on);
const photo = new Schema({ diary: { type: Id, ref: 'CnDiary', index: true }, site: { type: Id, ref: 'CnSite', index: true }, work: str, day, jpg: { type: Buffer, required: true }, web: { type: Boolean, default: false }, by: who }, on);

const m = (n, s) => mongoose.model(n, s);
module.exports = {
  Setting: m('CnSetting', setting), Lead: m('CnLead', lead), Estimate: m('CnEstimate', estimate), Site: m('CnSite', site), Worker: m('CnWorker', worker), WorkDay: m('CnWorkDay', workDay),
  Work: m('CnWork', work), Supplier: m('CnSupplier', supplier), Purchase: m('CnPurchase', purchase), Use: m('CnUse', use), Money: m('CnMoney', money), Diary: m('CnDiary', diary), Photo: m('CnPhoto', photo),
  MODES, MONEY_KINDS, EXPENSE_TYPES, LEAD_STATUS, SITE_STATUS, TRADES, UNITS, WORK_UNITS, WORKS, nameKey
};
