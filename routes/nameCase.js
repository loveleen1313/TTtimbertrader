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

module.exports = nameCase;
