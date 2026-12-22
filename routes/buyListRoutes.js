// ======================================================================
//  To buy (/tobuy): material we need to buy, noted the moment someone remembers it.
//  The same item written again (under any of its names) adds to the line already there.
//  Each line shows what we own and how often customers asked for it but we didn't have it
//  (from Missed enquiries). Tick it when bought.
// ======================================================================
const express = require('express');
const moment = require('moment-timezone');
const BuyNeed = require('./buyListModel');
const Item = require('./product');
const userModel = require('./users');
const { LostEnquiry } = require('./enquiryModel');
const Calc = require('./stockCalc');

const router = express.Router();
const TZ = 'Asia/Kolkata';
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
const isId = v => /^[a-f\d]{24}$/i.test(String(v || ''));
const S = v => String(v == null ? '' : v);
const text = (v, max) => S(v).replace(/\s+/g, ' ').trim().slice(0, max);
const num = v => { const n = Number(S(v).replace(/[,\s]/g, '')); return S(v).trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined; };

const backTo = (req, extra) => {
  const b = S(req.body.back);
  const base = /^\/(tobuy|enquiries)(\?[^\s#]*)?(#[\w-]*)?$/.test(b) ? b : '/tobuy';
  if (!extra) return base;
  const [p, h] = base.split('#');
  return p + (p.includes('?') ? '&' : '?') + extra + (h ? '#' + h : '');
};
const fromEnquiries = req => /^\/enquiries/.test(S(req.body.back));
const refuse = (req, res, msg) => { res.locals.skipDaybook = true; res.redirect(backTo(req, 'msg=' + encodeURIComponent(msg))); };

// ---------- Page ----------
router.get('/tobuy', isLoggedIn, async (req, res) => {
  try {
    const since = moment.tz(TZ).subtract(90, 'days').toDate();
    const boughtSince = moment.tz(TZ).subtract(60, 'days').toDate();
    const [open, bought, items, users, asked] = await Promise.all([
      BuyNeed.find({ done: false }).sort({ urgent: -1, createdAt: 1 }).lean(),
      BuyNeed.find({ done: true, doneAt: { $gte: boughtSince } }).sort({ doneAt: -1 }).limit(100).lean(),
      Item.find({}).select('itemName totalQuantity workingQuantity').lean(),
      userModel.find({}).select('fullname username').lean(),
      LostEnquiry.find({ at: { $gte: since }, reasons: { $in: ['not_available', 'short_qty'] } }).select('items at').lean()
    ]);
    const who = new Map(users.map(u => [S(u._id), S(u.fullname || u.username).trim() || 'Someone']));
    const prod = new Map(); items.forEach(i => { const k = Calc.keyOf(i.itemName); if (k && !prod.has(k)) prod.set(k, i); });
    const askedBy = new Map();
    asked.forEach(e => (e.items || []).forEach(it => {
      const k = Calc.keyOf(it.name); if (!k) return;
      const a = askedBy.get(k) || { times: 0, qty: 0 }; a.times++; a.qty += Number(it.qty) || 0; askedBy.set(k, a);
    }));
    const when = d => d ? moment(d).tz(TZ).format('D MMM, h:mm a') : '';
    const view = b => {
      const k = Calc.keyOf(b.name), p = prod.get(k), a = askedBy.get(k);
      return {
        id: S(b._id), name: b.name, listName: p && Calc.rawKey(p.itemName) !== Calc.rawKey(b.name) ? p.itemName : '',
        qty: b.qty, note: b.note || '', urgent: !!b.urgent,
        owned: p ? Number(p.totalQuantity) || 0 : null, working: p ? Number(p.workingQuantity) || 0 : null,
        asked: a || null,
        by: b.by ? who.get(S(b.by)) || 'Someone' : '', at: when(b.createdAt),
        doneBy: b.doneBy ? who.get(S(b.doneBy)) || 'Someone' : '', doneAt: when(b.doneAt),
        mine: S(b.by) === S(req.user._id)
      };
    };
    // Items customers asked for that are not on the list yet
    const onList = new Set(open.map(b => Calc.keyOf(b.name)));
    const suggestions = [...askedBy].filter(([k]) => !onList.has(k)).map(([k, a]) => {
      const p = prod.get(k);
      const name = p ? p.itemName : (asked.flatMap(e => e.items || []).find(it => Calc.keyOf(it.name) === k) || {}).name;
      return { name, times: a.times, qty: a.qty, owned: p ? Number(p.totalQuantity) || 0 : null };
    }).filter(s => s.name).sort((a, b) => b.times - a.times).slice(0, 8);

    res.render('tobuy', {
      open: open.map(view), bought: bought.map(view), suggestions,
      products: items.map(i => i.itemName).filter(Boolean).sort((a, b) => a.localeCompare(b)),
      message: text(req.query.msg, 160), saved: text(req.query.saved, 20)
    });
  } catch (e) {
    console.error('to buy page', e);
    res.status(500).send('Could not open the to-buy list');
  }
});

// ---------- Add (adds to the line already there for the same item) ----------
router.post('/tobuy', isLoggedIn, async (req, res) => {
  try {
    const name = text(req.body.name, 80);
    if (!name) return refuse(req, res, 'Please write what to buy.');
    const qty = num(req.body.qty), note = text(req.body.note, 300), urgent = req.body.urgent === 'on' || req.body.urgent === '1';
    const key = Calc.keyOf(name);
    const same = (await BuyNeed.find({ done: false }).lean()).find(b => Calc.keyOf(b.name) === key);
    if (same) {
      const set = {};
      if (qty != null) set.qty = (Number(same.qty) || 0) + qty;
      if (note && !S(same.note).includes(note)) set.note = [same.note, note].filter(Boolean).join(' · ').slice(0, 600);
      if (urgent) set.urgent = true;
      if (Object.keys(set).length) await BuyNeed.updateOne({ _id: same._id }, { $set: set });
      res.locals.daybookCtx = same.name + (qty != null ? ' +' + qty + ' (now ' + set.qty + ')' : '') + (note ? ' · "' + note + '"' : '');
      return res.redirect(backTo(req, fromEnquiries(req) ? 'tobuy=1' : 'saved=added'));
    }
    await BuyNeed.create({ name, qty, note, urgent, by: req.user._id });
    res.locals.daybookCtx = name + (qty != null ? ' ×' + qty : '') + (urgent ? ' · urgent' : '') + (note ? ' · "' + note + '"' : '');
    res.redirect(backTo(req, fromEnquiries(req) ? 'tobuy=1' : 'saved=1'));
  } catch (e) {
    console.error('to buy add', e);
    refuse(req, res, 'Could not save. Please try again.');
  }
});

// ---------- Edit ----------
router.post('/tobuy/:id', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, 'Not found.');
    const name = text(req.body.name, 80);
    if (!name) return refuse(req, res, 'Please write what to buy.');
    const qty = num(req.body.qty);
    const update = { $set: { name: require('./nameCase').itemNameCase(name), note: text(req.body.note, 600), urgent: req.body.urgent === 'on' || req.body.urgent === '1' } };
    if (qty != null) update.$set.qty = qty; else update.$unset = { qty: 1 };
    const r = await BuyNeed.updateOne({ _id: req.params.id }, update);
    if (!r.matchedCount) return refuse(req, res, 'Not found.');
    res.locals.daybookCtx = name + (qty != null ? ' ×' + qty : '');
    res.redirect(backTo(req, 'saved=1'));
  } catch (e) {
    console.error('to buy edit', e);
    refuse(req, res, 'Could not save. Please try again.');
  }
});

// ---------- Bought / not bought ----------
router.post('/tobuy/:id/done', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, 'Not found.');
    const done = req.body.done !== '0';
    const b = await BuyNeed.findByIdAndUpdate(req.params.id, done ? { $set: { done: true, doneAt: new Date(), doneBy: req.user._id } } : { $set: { done: false }, $unset: { doneAt: 1, doneBy: 1 } }, { new: true }).lean();
    if (!b) return refuse(req, res, 'Not found.');
    res.locals.daybookCtx = b.name + (b.qty ? ' ×' + b.qty : '') + (done ? ' → bought' : ' → back on the list');
    res.redirect(backTo(req));
  } catch (e) {
    console.error('to buy done', e);
    refuse(req, res, 'Could not change it. Please try again.');
  }
});

// ---------- Delete (only by the person who added it) ----------
router.post('/tobuy/:id/delete', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, 'Not found.');
    const b = await BuyNeed.findById(req.params.id).lean();
    if (!b) return refuse(req, res, 'Not found.');
    if (S(b.by) !== S(req.user._id)) return refuse(req, res, 'Only the person who added it can delete it. Tick it as bought instead.');
    await BuyNeed.deleteOne({ _id: b._id });
    res.locals.daybookCtx = b.name + (b.qty ? ' ×' + b.qty : '');
    res.redirect(backTo(req));
  } catch (e) {
    console.error('to buy delete', e);
    refuse(req, res, 'Could not delete. Please try again.');
  }
});

module.exports = router;
