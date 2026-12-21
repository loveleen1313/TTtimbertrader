/*
  One-off: write old names the way new ones are now saved (routes/nameCase.js):
  "Capital first letter, rest small" for every word, extra spaces removed.
      "SATISH KUMAR "  -> "Satish Kumar"        "Farma plate 9\" " -> "Farma Plate 9\""

  Fields: client name, site name, item name (stock list, items issued, items returned),
  sale customer + sale item names, purchase supplier + purchase item names, extra-charge names,
  labour, transport, godown and supplier names. Login users are NOT touched.

  Usage (from the project folder):
    node scripts/normalize-names.js            dry run: shows what it would change
    node scripts/normalize-names.js --apply    saves every old value to backups/, then changes them
    node scripts/normalize-names.js --undo backups/names-....json   puts the old values back
*/
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const nameCase = require('../routes/nameCase');

const APPLY = process.argv.includes('--apply');
const undoAt = process.argv.indexOf('--undo');

// [model file, top-level fields, [list field, field inside each list entry]]
const TARGETS = [
  ['client', ['clientName']],
  ['clientsite', ['clientNamesite']],
  ['product', ['itemName']],
  ['generalout', ['itemoutname']],
  ['returnitem', ['Itemname']],
  ['Sale', ['name'], ['items', 'itemName']],
  ['buyitem', ['supplier'], ['items', 'itemName']],
  ['additionalcharges', ['additionalchargesName']],
  ['Labour', ['name']],
  ['transport', ['name']],
  ['supplier', ['name']],
];

function modelOf(file) {
  const m = require('../routes/' + file);
  return m.modelName ? m : null;
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const { Godown } = require('../routes/stockModels');
  const models = TARGETS.map(([file, fields, list]) => ({ M: modelOf(file), fields, list }));
  models.push({ M: Godown, fields: ['name'] });

  if (undoAt > -1) {
    const backup = JSON.parse(fs.readFileSync(process.argv[undoAt + 1], 'utf8'));
    let n = 0;
    for (const [coll, rows] of Object.entries(backup.changed)) {
      const ops = rows.map(r => ({ updateOne: { filter: { _id: new mongoose.Types.ObjectId(r.id) }, update: { $set: r.old } } }));
      for (let i = 0; i < ops.length; i += 1000) n += (await db.collection(coll).bulkWrite(ops.slice(i, i + 1000), { ordered: false })).modifiedCount;
    }
    console.log('Undone: ' + n + ' records given their old names back.');
    return mongoose.disconnect();
  }

  const plan = {};   // collection -> [{ id, old: {path: oldValue}, now: {path: newValue} }]
  for (const { M, fields, list } of models) {
    const coll = M.collection.collectionName;
    const proj = {}; fields.forEach(f => { proj[f] = 1; }); if (list) proj[list[0]] = 1;
    const rows = []; let changes = 0;
    for await (const d of db.collection(coll).find({}).project(proj)) {
      const old = {}, now = {};
      for (const f of fields) {
        if (typeof d[f] === 'string' && nameCase(d[f]) !== d[f]) { old[f] = d[f]; now[f] = nameCase(d[f]); }
      }
      if (list && Array.isArray(d[list[0]])) {
        d[list[0]].forEach((e, i) => {
          const v = e && e[list[1]];
          if (typeof v === 'string' && nameCase(v) !== v) { const p = `${list[0]}.${i}.${list[1]}`; old[p] = v; now[p] = nameCase(v); }
        });
      }
      if (Object.keys(now).length) { rows.push({ id: String(d._id), old, now }); changes += Object.keys(now).length; }
    }
    plan[coll] = rows;
    const ex = rows.slice(0, 3).map(r => Object.keys(r.now).map(k => `"${r.old[k]}" → "${r.now[k]}"`)[0]).join(',  ');
    console.log(`${coll.padEnd(18)} ${String(rows.length).padStart(6)} records, ${String(changes).padStart(6)} names   e.g. ${ex}`);
    const unique = (await db.collection(coll).indexes()).filter(ix => ix.unique && Object.keys(ix.key).some(k => fields.includes(k) || (list && k.startsWith(list[0]))));
    if (unique.length) console.log('   NOTE unique index on a name field:', JSON.stringify(unique.map(ix => ix.key)));
  }
  const total = Object.values(plan).reduce((s, r) => s + r.length, 0);
  console.log(`\n${total} records would change.`);

  if (!APPLY) { console.log('Dry run: nothing was changed. Run again with --apply.'); return mongoose.disconnect(); }

  const dir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `names-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  const changed = {};
  for (const [coll, rows] of Object.entries(plan)) changed[coll] = rows.map(r => ({ id: r.id, old: r.old }));
  fs.writeFileSync(file, JSON.stringify({ changedAt: new Date(), note: 'Old name values before normalize-names.js', changed }));
  console.log('Backup saved: ' + file);

  let n = 0;
  for (const [coll, rows] of Object.entries(plan)) {
    // only change a name that still has the old value (someone may have edited it meanwhile)
    const ops = rows.map(r => ({ updateOne: { filter: { _id: new mongoose.Types.ObjectId(r.id), ...r.old }, update: { $set: r.now } } }));
    let m = 0;
    for (let i = 0; i < ops.length; i += 1000) m += (await db.collection(coll).bulkWrite(ops.slice(i, i + 1000), { ordered: false })).modifiedCount;
    console.log(`${coll}: ${m} of ${rows.length} records changed`);
    n += m;
  }
  console.log(`Done: ${n} records changed.`);
  await mongoose.disconnect();
})().catch(async e => {
  console.error('Failed:', e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
