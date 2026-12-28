// Contractors and other people of the building trade: who they are, their rates, and how good they are.
// Shared by both businesses (see contractorRoutes.js).
const mongoose = require('mongoose');
const nameCase = require('./nameCase');

const WORKS = ['Mason / brick work', 'Labour contractor', 'Shuttering', 'Steel fixing', 'Electrician', 'Plumber', 'Painter', 'POP / false ceiling',
  'Tiles & marble', 'Carpenter', 'Welding & grills', 'Aluminium & glass', 'Waterproofing', 'Digging & JCB', 'Demolition', 'Borewell',
  'Roofing & sheds', 'AC & ducting', 'Lift', 'Fire safety', 'Architect', 'Engineer', 'Interior design', 'Material supplier', 'Transport'];
const UNITS = ['sq ft', 'running ft', 'cubic ft', 'day', 'point', 'piece', 'kg', 'full job'];
const STARS = { 1: 'Do not use', 2: 'Not good', 3: 'Okay', 4: 'Good', 5: 'Very good' };

const who = { type: mongoose.Schema.Types.ObjectId, ref: 'User' };
const rateSchema = new mongoose.Schema({
  work: { type: String, trim: true },
  kind: { type: String, trim: true },                                      // "Gypsum", "PVC": one person can have a rate for each type
  rate: { type: Number, min: 0 },
  to: { type: Number, min: 0 },                                            // the rate goes from `rate` up to this (empty: one fixed rate)
  unit: { type: String, trim: true },
  material: { type: String, enum: ['', 'labour', 'with'], default: '' },   // labour only / with material
  what: { type: String, trim: true },                                      // "2 coats with putty"
  at: { type: Date, default: Date.now }, by: who
});
const reviewSchema = new mongoose.Schema({
  stars: { type: Number, min: 1, max: 5 },
  used: { type: Boolean, default: false },      // true: we used them ourselves; false: someone told us
  from: { type: String, trim: true },           // who told us
  text: { type: String, trim: true },
  at: { type: Date, default: Date.now }, by: who
});
const contractorSchema = new mongoose.Schema({
  name: { type: String, set: nameCase, trim: true },
  phone: { type: String, trim: true, index: true },
  phone2: { type: String, trim: true },
  works: [{ type: String, trim: true }],
  bestFor: [{ type: String, trim: true }],      // works for which this is our best person (one person per work)
  area: { type: String, trim: true },
  note: { type: String, trim: true },
  rates: [rateSchema],
  reviews: [reviewSchema],
  hidden: { type: Boolean, default: false },    // deleted (can be brought back)
  by: who
}, { timestamps: true });

// Photos of a person's rate list, card or work (made small by the browser before it is sent)
const photoSchema = new mongoose.Schema({
  person: { type: mongoose.Schema.Types.ObjectId, ref: 'Contractor', index: true },
  jpg: { type: Buffer, required: true },
  by: who
}, { timestamps: true });

module.exports = { ContractorPhoto: mongoose.model('ContractorPhoto', photoSchema), Contractor: mongoose.model('Contractor', contractorSchema), WORKS, UNITS, STARS };
