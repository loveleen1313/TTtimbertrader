// Other names an item is written under ("Vibrator Petrol", "Petrol Vibrater"…), each linked to
// one item of the item list. Old records are not changed: names are matched when pages are worked
// out (see stockCalc.keyOf and itemNameRoutes.js).
const mongoose = require('mongoose');

const itemAliasSchema = new mongoose.Schema({
  name: { type: String, trim: true, required: true },                 // as written
  key: { type: String, required: true, unique: true },                // capitals, letters and digits only
  item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('ItemAlias', itemAliasSchema);
