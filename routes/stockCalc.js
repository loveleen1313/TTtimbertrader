// Item names and the pieces on receipts. The stock itself is worked out in stockNow.js.
// Item names are typed in many ways ("BALLI10-FT", "Balli 10 ft"), so items are matched by a
// cleaned-up key: capitals, letters and digits only.

// One item can also be written under other names ("Vibrator Petrol" = "Petrol Vibrator"). Those are
// linked on the Item names page (itemNameRoutes.js), which fills ALIAS: other name's key → item's key.
// keyOf gives the item's key for any of its names, so every page counts them as one item.

const S = v => String(v == null ? '' : v);
const num = v => Number(v) || 0;
const rawKey = name => S(name).toUpperCase().replace(/[^A-Z0-9]/g, '');
let ALIAS = new Map();
let NAMES = new Map();                                // item key → name in the item list
const canon = key => ALIAS.get(key) || key;           // for keys already saved (stock entries)
const keyOf = name => canon(rawKey(name));
const setAliases = (map, names) => { ALIAS = map instanceof Map ? map : new Map(); if (names instanceof Map) NAMES = names; };
const aliasMap = () => ALIAS;
const nameMap = () => NAMES;
// The item list's name for any way of writing an item: "Vibrator Petrol", "petrol-vibrator" → "Petrol Vibrator".
// A name that is not an item (and not linked to one) is returned unchanged.
const listName = name => {
  if (typeof name !== 'string') return name;
  const k = rawKey(name);
  return (k && NAMES.get(canon(k))) || name;
};

const PLATES = [9, 12, 15, 18, 21, 24, 27];
// A 9 inch plate of 5ft and one of 10ft are different pieces, so in the stock each height has its own name:
// 'Farma Plate 9" 10ft'. The item list keeps the height in the category (3 = 5ft … 6 = 10ft).
const HEIGHTS = { 3: '5ft', 4: '6ft', 5: '9ft', 6: '10ft' };
const heightOf = v => (/(\d+)\s*ft/i.exec(S(v)) || [])[1];                       // 'Height 10ft' → 10
const plateName = (n, height) => 'Farma Plate ' + n + '"' + (heightOf(height) ? ' ' + heightOf(height) + 'ft' : '');
const stockName = item => (/^FARMAPLATE\d+$/.test(rawKey(item.itemName)) && HEIGHTS[item.itemCategory] ? S(item.itemName).trim() + ' ' + HEIGHTS[item.itemCategory] : S(item.itemName));
const allHeights = key => (/^(FARMAPLATE(?:9|12|15|18|21|24|27))(?:5|6|9|10)FT$/.exec(key) || [])[1] || key;   // FARMAPLATE910FT → FARMAPLATE9
// Scaffolding parts: field on the issue / return line → item name (same names the stock code uses)
const SCAFF_PARTS = [
  ['cuplock10ftno', 'Cuplock 10ft'], ['cuplock8ftno', 'Cuplock 8ft'], ['cuplock5ftno', 'Cuplock 5ft'],
  ['ledger5ftno', 'Ledger 5ft'], ['ledger3ftno', 'Ledger 3ft'], ['ledger6ft5inchno', 'Ledger 6.5ft'], ['ledger1_5ftno', 'Ledger 1.5ft'],
  ['pinscaffoldingno', 'Pin'], ['basejackno', 'Base Jack'], ['wheelscaffolding', 'Wheel'],
  ['woodernchaliscaffolding', 'Woodern Chali'], ['steelchalscaffolding', 'Steel Chali'],
];

// Every item on one receipt: { key, name, out, back, pending }
function receiptLines(r) {
  const lines = [];
  const add = (name, out, back) => {
    out = num(out); back = num(back);
    if (!S(name).trim() || (!out && !back)) return;
    lines.push({ key: keyOf(name), name: S(name).trim(), out, back, pending: Math.max(0, out - back) });
  };
  (r.generalitemreceipt || []).forEach(it => {
    if (!it) return;
    add(it.itemoutname, it.Quantity, (it.onngoing || []).reduce((s, x) => s + num(x && x.quantity), 0));
  });
  (r.farmaitemreceipt || []).forEach(it => {
    if (!it) return;
    const rets = it.onngoing || it.ongoing || [];
    const sets = num(it.noofsetsfarma);
    // Most farma returns record only the sets that came back, not the plates:
    // then count plates back in proportion to the sets returned
    const platesBack = (x, f) => {
      if (!x) return 0;
      const written = PLATES.some(n => num(x['plate' + n + 'inchfarma']));
      return written ? num(x[f]) : (sets ? Math.round(num(it[f]) * num(x.noofsetsfarma) / sets) : 0);
    };
    PLATES.forEach(n => {
      const f = 'plate' + n + 'inchfarma';
      add(plateName(n, it.heightfarma), it[f], Math.min(num(it[f]), rets.reduce((s, x) => s + platesBack(x, f), 0)));
    });
  });
  (r.scaffoldingitemreceipt || []).forEach(it => {
    if (!it) return;
    const rets = it.returnscaffolding || [];
    // Return lines keep Ledger 6.5ft in "currentLedger6ft5in", not "ledger6ft5inchno"
    const back = (x, f) => num(x && x[f]) || (f === 'ledger6ft5inchno' ? num(x && x.currentLedger6ft5in) : 0);
    SCAFF_PARTS.forEach(([f, name]) => add(name, it[f], rets.reduce((s, x) => s + back(x, f), 0)));
  });
  return lines;
}

const bump = (map, g, key, n) => {
  if (!map.has(g)) map.set(g, new Map());
  const m = map.get(g);
  m.set(key, (m.get(key) || 0) + n);
};

// Material still out on open receipts, per godown ('none' = receipt has no godown yet)
function onRent(receipts) {
  const rent = new Map(), names = new Map(), where = new Map();
  receipts.forEach(r => {
    if (!r || Number(r.final) === 1) return;
    const g = r.godown ? S(r.godown._id || r.godown) : 'none';
    receiptLines(r).forEach(l => {
      if (!l.pending) return;
      bump(rent, g, l.key, l.pending);
      if (!names.has(l.key)) names.set(l.key, l.name);
      if (!where.has(l.key)) where.set(l.key, []);
      where.get(l.key).push({ receipt: r, godown: g, qty: l.pending });
    });
  });
  return { rent, names, where };
}

module.exports = { keyOf, rawKey, canon, setAliases, aliasMap, nameMap, listName, receiptLines, onRent, PLATES, SCAFF_PARTS, stockName, allHeights };
