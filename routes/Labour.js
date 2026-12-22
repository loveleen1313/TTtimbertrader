// models/Labour.js — a worker or staff member: pay terms and contact details.
// Attendance lives in LabourDay (one record per worker per day); payments are money entries
// (moneyinandout) so they also show in the cash book, linked here through `advances`.
const mongoose = require('mongoose');

const labourSchema = new mongoose.Schema({
  name: { type: String, trim: true, required: true, maxlength: 100, set: require('./nameCase') },
  phoneno: { type: String, trim: true, maxlength: 20 },
  aka: { type: String, trim: true, maxlength: 200 },          // other spellings used in Money in/out, comma between
  role: { type: String, trim: true, maxlength: 60 },          // Helper, Carpenter, Driver, Fitter...
  address: { type: String, trim: true, maxlength: 300 },
  details: { type: String, trim: true, maxlength: 1000 },
  comment: String,                                              // old field, kept for older records

  // Monthly: fixed salary, absent days cut from it. Daily: paid for each day worked.
  // Work: no salary; each day they get a usual amount or whatever that day's work comes to.
  payType: { type: String, enum: ['monthly', 'daily', 'work'], default: 'monthly' },
  salary: { type: Number, min: 0, default: 0 },                // per month
  dailyWage: { type: Number, min: 0, default: 0 },             // per day (work: the usual amount, may be 0)
  overtimeRate: { type: Number, min: 0, default: 0 },          // per extra hour
  weeklyOff: { type: Number, min: -1, max: 6, default: 0 },    // 0 = Sunday, -1 = none

  joinedOn: Date,
  active: { type: Boolean, default: true },
  leftOn: Date,

  advances: [{ type: mongoose.Schema.Types.ObjectId, ref: 'moneyinandout' }],   // every payment
  holidays: [{ type: Date }],                                   // old, unused
  halfDays: [{ type: Date }]                                    // old, unused
}, { timestamps: true });

module.exports = mongoose.model('Labour', labourSchema);
