// Stock in each godown, worked out from:
//   owned  – opening stock, purchases, transfers, damage, sales, corrections (StockMove)
//   on rent – material on open receipts that has not come back yet, counted against the
//             receipt's godown (returns go back to the godown the material came from)
//   in godown = owned − on rent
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
      add('Farma Plate ' + n + '"', it[f], Math.min(num(it[f]), rets.reduce((s, x) => s + platesBack(x, f), 0)));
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

// What each godown owns, from the stock entries
function owned(moves) {
  const own = new Map();
  moves.forEach(m => {
    const q = num(m.qty), g = S(m.godown);
    if (m.kind === 'transfer') { bump(own, g, m.key, -q); if (m.toGodown) bump(own, S(m.toGodown), m.key, q); }
    else if (m.kind === 'damage' || m.kind === 'sold') bump(own, g, m.key, -q);
    else if (m.kind === 'adjust') bump(own, g, m.key, q);
    else bump(own, g, m.key, q);       // opening, purchase
  });
  return own;
}

// One row per item: per godown owned / on rent / in godown, and totals
function grid({ godowns, items, moves, receipts }) {
  const catalog = new Map();
  (items || []).forEach(i => {
    const k = keyOf(i.itemName);
    if (!k) return;
    const c = catalog.get(k);
    // duplicates in the item list: keep the first name, the highest alert level
    if (!c) catalog.set(k, { name: S(i.itemName).trim(), alert: num(i.alertQuantity), unit: i.unit || '' });
    else c.alert = Math.max(c.alert, num(i.alertQuantity));
  });
  const own = owned(moves || []);
  const { rent, names, where } = onRent(receipts || []);
  const moveNames = new Map((moves || []).map(m => [m.key, m.name]));

  const gIds = godowns.map(g => S(g._id));
  const keys = new Set([...catalog.keys(), ...moveNames.keys()]);
  const rentKeys = new Set();
  rent.forEach(m => m.forEach((q, k) => rentKeys.add(k)));

  const rows = [];
  const unlisted = [];       // on rent but not in the item list and never entered: usually a typo
  rentKeys.forEach(k => { if (!keys.has(k)) unlisted.push({ key: k, name: names.get(k), qty: [...rent.values()].reduce((s, m) => s + (m.get(k) || 0), 0), receipts: (where.get(k) || []).length }); });

  keys.forEach(k => {
    const per = gIds.map(g => {
      const o = (own.get(g) && own.get(g).get(k)) || 0;
      const r = (rent.get(g) && rent.get(g).get(k)) || 0;
      return { godown: g, owned: o, rent: r, inGodown: o - r };
    });
    const noGodown = (rent.get('none') && rent.get('none').get(k)) || 0;
    const c = catalog.get(k);
    const row = {
      key: k,
      name: (c && c.name) || moveNames.get(k) || names.get(k) || k,
      unit: c ? c.unit : '',
      alert: c ? c.alert : 0,
      listed: !!c,
      per,
      owned: per.reduce((s, p) => s + p.owned, 0),
      rent: per.reduce((s, p) => s + p.rent, 0) + noGodown,
      rentNoGodown: noGodown,
      inGodowns: per.reduce((s, p) => s + p.inGodown, 0),
      entered: (moves || []).some(m => m.key === k),
    };
    row.low = row.alert > 0 && row.entered && row.inGodowns <= row.alert;
    row.negative = per.some(p => p.inGodown < 0);
    rows.push(row);
  });
  rows.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  unlisted.sort((a, b) => b.qty - a.qty);
  return { rows, unlisted, where };
}

module.exports = { keyOf, rawKey, canon, setAliases, aliasMap, nameMap, listName, receiptLines, onRent, owned, grid, PLATES, SCAFF_PARTS };
