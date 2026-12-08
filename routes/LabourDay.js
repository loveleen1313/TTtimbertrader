// One worker, one day: were they there, extra hours, and what they worked on.
const mongoose = require('mongoose');

const labourDaySchema = new mongoose.Schema({
  labour: { type: mongoose.Schema.Types.ObjectId, ref: 'Labour', required: true },
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },   // India date, YYYY-MM-DD
  // P present, H half day, A absent, L paid leave, O weekly off / holiday
  status: { type: String, enum: ['P', 'H', 'A', 'L', 'O'], required: true },
  overtime: { type: Number, min: 0, max: 24, default: 0 },              // extra hours
  site: { type: String, trim: true, maxlength: 120 },                   // where they worked
  work: { type: String, trim: true, maxlength: 300 },                   // what they did
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

labourDaySchema.index({ labour: 1, day: 1 }, { unique: true });
labourDaySchema.index({ day: 1 });

module.exports = mongoose.model('LabourDay', labourDaySchema);
