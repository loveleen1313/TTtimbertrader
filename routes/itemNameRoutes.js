// ======================================================================
//  Item names (/itemnames): one item, many names.
//  Staff write the same item in different ways ("Petrol Vibrator", "Vibrator Petrol",
//  "Patrol Vibretor"). Each other name is linked here to one item of the item list, and from
//  then on every page (item summary, stock, missed enquiries, to buy) counts it as that item.
//  Old receipts are not changed; names are matched when the pages are worked out.
// ======================================================================
const express = require('express');
const ItemAlias = require('./itemAliasModel');
const Item = require('./product');
const generalout = require('./generalout');
const Calc = require('./stockCalc');

const router = express.Router();
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
const isId = v => /^[a-f\d]{24}$/i.test(String(v || ''));
const S = v => String(v == null ? '' : v);
const clean = v => S(v).replace(/\s+/g, ' ').trim().slice(0, 80);

// ---------- Keep the name links in memory (stockCalc.keyOf uses them) ----------
async function refreshAliases() {
  const [aliases, items] = await Promise.all([
    ItemAlias.find({}).select('key item').lean(),
    Item.find({}).select('itemName').lean()
  ]);
  const itemKey = new Map(items.map(i => [S(i._id), Calc.rawKey(i.itemName)]));
  const map = new Map();
  aliases.forEach(a => { const t = itemKey.get(S(a.item)); if (t && a.key && a.key !== t) map.set(a.key, t); });
  // An item may itself be linked to another item: follow the links to the end
  for (const k of [...map.keys()]) {
    let t = map.get(k); const seen = new Set([k]);
    while (map.has(t) && !seen.has(t)) { seen.add(t); t = map.get(t); }
    if (t === k) map.delete(k); else map.set(k, t);
  }
  const names = new Map();
  items.forEach(i => { const k = Calc.rawKey(i.itemName); if (k && !names.has(k)) names.set(k, String(i.itemName).replace(/\s+/g, ' ').trim()); });
  Calc.setAliases(map, names);
  try { require('./itemCalc').forget(); } catch (e) { /* not loaded yet */ }
  return map;
}
let ready = null;
const loadAliases = () => (ready = refreshAliases().catch(e => { console.error('Item names could not be loaded:', e.message); }));
setTimeout(loadAliases, 500).unref();
setInterval(loadAliases, 5 * 60 * 1000).unref();   // in case they were changed on another computer

// The item list changed (item added, renamed, deleted): load the names again
router.use((req, res, next) => {
  if (req.method !== 'GET' && /^\/(ttproduct|edit\/|deleteitem\/|poojaproduct)/i.test(req.path)) res.on('finish', () => { if (res.statusCode < 400) loadAliases(); });
  if (req.method === 'GET' && /^\/deleteitem\//i.test(req.path)) res.on('finish', () => loadAliases());
  next();
});

// For the pages: every way of writing an item → the item list's name, so an item box shows the
// list name as soon as another name is picked or typed (see the script in the navbar)
router.get('/itemnames/map.json', isLoggedIn, async (req, res) => {
  await ready;
  const out = {};
  Calc.nameMap().forEach((name, k) => { out[k] = name; });
  Calc.aliasMap().forEach((to, k) => { const n = Calc.nameMap().get(to); if (n) out[k] = n; });
  res.set('Cache-Control', 'private, max-age=60').json(out);
});

// ---------- Similar names, to suggest the item ----------
const pairs = s => { const out = []; for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2)); return out; };
function likeness(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const pa = pairs(a), pb = pairs(b);
  if (!pa.length || !pb.length) return 0;
  const m = new Map(); pb.forEach(p => m.set(p, (m.get(p) || 0) + 1));
  let hit = 0; pa.forEach(p => { const n = m.get(p); if (n) { hit++; m.set(p, n - 1); } });
  let score = 2 * hit / (pa.length + pb.length);
  // same letters in another order ("VIBRATORPETROL" / "PETROLVIBRATOR")
  if ([...a].sort().join('') === [...b].sort().join('')) score = Math.max(score, .9);
  return score;
}

const backTo = (req, extra) => {
  const b = S(req.body.back);
  const base = /^\/(itemnames|enquiries|tobuy)(\?[^\s#]*)?(#[\w-]*)?$/.test(b) ? b : '/itemnames';
  if (!extra) return base;
  const [p, h] = base.split('#');
  return p + (p.includes('?') ? '&' : '?') + extra + (h ? '#' + h : '');
};
const refuse = (req, res, msg) => { res.locals.skipDaybook = true; res.redirect(backTo(req, 'msg=' + encodeURIComponent(msg))); };

// ---------- Page ----------
router.get('/itemnames', isLoggedIn, async (req, res) => {
  try {
    await ready;
    const [items, aliases, typed] = await Promise.all([
      Item.find({}).select('itemName totalQuantity').lean(),
      ItemAlias.find({}).sort({ name: 1 }).lean(),
      generalout.aggregate([{ $group: { _id: '$itemoutname', n: { $sum: 1 }, last: { $max: '$Dateandtime' } } }])
    ]);
    items.sort((a, b) => S(a.itemName).localeCompare(S(b.itemName), 'en', { sensitivity: 'base' }));

    const byItem = new Map();
    aliases.forEach(a => { const k = S(a.item); if (!byItem.has(k)) byItem.set(k, []); byItem.get(k).push({ id: S(a._id), name: a.name }); });
    const itemKeys = new Map(items.map(i => [Calc.rawKey(i.itemName), i]));
    const aliasKeys = new Set(aliases.map(a => a.key));

    // How many receipt lines each item has, counting its other names
    const lines = new Map();
    // Names on receipts that are neither an item nor linked yet
    const unknown = new Map();
    for (const t of typed) {
      const name = clean(t._id); const raw = Calc.rawKey(name);
      if (!raw) continue;
      const k = Calc.keyOf(name);
      lines.set(k, (lines.get(k) || 0) + t.n);
      if (itemKeys.has(raw) || aliasKeys.has(raw)) continue;
      if (!unknown.has(raw)) unknown.set(raw, { key: raw, names: new Map(), n: 0, last: null });
      const u = unknown.get(raw);
      u.n += t.n; u.names.set(name, (u.names.get(name) || 0) + t.n);
      if (t.last && (!u.last || t.last > u.last)) u.last = t.last;
    }
    const list = items.map(i => ({ id: S(i._id), name: i.itemName, key: Calc.rawKey(i.itemName) }));
    const unknownRows = [...unknown.values()].map(u => {
      const name = [...u.names].sort((a, b) => b[1] - a[1])[0][0];
      // Only suggest an item with the same numbers (sizes, weights): "Balli 8ft" is never "Balli 9ft"
      const nums = k => (k.match(/\d+/g) || []).join(',');
      let best = null, bestScore = 0;
      for (const it of list) {
        if (nums(it.key) !== nums(u.key)) continue;
        const s = likeness(u.key, it.key); if (s > bestScore) { best = it; bestScore = s; }
      }
      return { key: u.key, name, spellings: u.names.size, n: u.n, last: u.last, suggest: bestScore >= .6 ? best.id : '', suggestName: bestScore >= .6 ? best.name : '', score: bestScore };
    }).sort((a, b) => b.n - a.n);

    res.render('itemnames', {
      items: items.map(i => ({ id: S(i._id), name: i.itemName, owned: Number(i.totalQuantity) || 0, aliases: byItem.get(S(i._id)) || [], lines: lines.get(Calc.keyOf(i.itemName)) || 0 })),
      unknownRows,
      linkedCount: aliases.length,
      showAll: req.query.all === '1',
      message: clean(req.query.msg).slice(0, 160),
      saved: req.query.saved === '1'
    });
  } catch (e) {
    console.error('item names page', e);
    res.status(500).send('Could not open the item names page');
  }
});

// ---------- Link a name to an item ----------
router.post('/itemnames', isLoggedIn, async (req, res) => {
  try {
    const names = (Array.isArray(req.body.name) ? req.body.name : S(req.body.name).split(/[\n,]+/)).map(clean).filter(Boolean).slice(0, 20);
    if (!isId(req.body.item)) return refuse(req, res, 'Please choose the item.');
    if (!names.length) return refuse(req, res, 'Please write the other name.');
    const item = await Item.findById(req.body.item).select('itemName').lean();
    if (!item) return refuse(req, res, 'Item not found.');
    const own = Calc.rawKey(item.itemName);
    const done = [];
    for (const name of names) {
      const key = Calc.rawKey(name);
      if (!key || key === own) continue;                       // same as the item's own name
      await ItemAlias.updateOne({ key }, { $set: { name, item: item._id, by: req.user._id } }, { upsert: true });
      done.push(name);
    }
    if (!done.length) return refuse(req, res, 'That is already the item’s own name.');
    await refreshAliases();
    res.locals.daybookCtx = done.join(', ') + ' → ' + item.itemName;
    res.redirect(backTo(req, 'saved=1'));
  } catch (e) {
    console.error('item name link', e);
    refuse(req, res, 'Could not save. Please try again.');
  }
});

// ---------- Unlink ----------
router.post('/itemnames/:id/delete', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, 'Name not found.');
    const a = await ItemAlias.findById(req.params.id).populate('item', 'itemName').lean();
    if (!a) return refuse(req, res, 'Name not found.');
    await ItemAlias.deleteOne({ _id: a._id });
    await refreshAliases();
    res.locals.daybookCtx = a.name + (a.item ? ' (was ' + a.item.itemName + ')' : '');
    res.redirect(backTo(req));
  } catch (e) {
    console.error('item name unlink', e);
    refuse(req, res, 'Could not remove it. Please try again.');
  }
});

module.exports = router;
module.exports.refreshAliases = refreshAliases;
module.exports.ready = () => ready;
