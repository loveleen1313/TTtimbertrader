// Names are kept as "Capital first letter, rest small" for every word:
//   "SATISH KUMAR " -> "Satish Kumar",  "ledger 6.5FT" -> "Ledger 6.5ft",  "M/S YUVRAJ" -> "M/S Yuvraj"
// Used as a Mongoose setter (set: nameCase) on name fields, so it runs when a record is saved or
// updated AND when a query searches by that field: findOne({ itemName: 'ledger 6.5ft' }) still
// finds "Ledger 6.5ft". Extra spaces are removed too. Anything that is not text is left alone.
function nameCase(v) {
  if (typeof v !== 'string') return v;
  return v
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/(^|[\s(\[\/])([a-z])/g, (m, before, letter) => before + letter.toUpperCase());
}

// For item names on receipts, returns, sales, purchases…: any other name of an item (linked on
// the Item names page) or another way of writing it is saved as the item list's name.
//   "Vibrator Petrol" -> "Petrol Vibrator",  "BALLI-10 FT" -> "Balli 10ft"
function itemNameCase(v) {
  if (typeof v !== 'string') return v;
  return require('./stockCalc').listName(nameCase(v));
}

// For the item list itself: its own names are saved as written, but a search by any other name
// of an item finds the item ({ itemName: 'Vibrator Petrol' } finds "Petrol Vibrator"), so stock
// counts are updated even when a receipt was written with another name.
function itemListNameCase(v) {
  const n = nameCase(v);
  if (typeof n !== 'string') return n;
  const isQuery = this && this.constructor && /Query/.test(this.constructor.name || '') && typeof this.getFilter === 'function';
  return isQuery ? require('./stockCalc').listName(n) : n;
}

module.exports = nameCase;
module.exports.itemNameCase = itemNameCase;
module.exports.itemListNameCase = itemListNameCase;
