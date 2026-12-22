// ======================================================================
//  Missed enquiries (/enquiries): customers who asked but did not take it.
//  One page to note them quickly, follow up, and see what is lost and why:
//  items asked for that we don't have, items people call costly, and the
//  reasons we lose customers. Mounted from routes/index.js; every page needs
//  a login; changes go to the daybook (see daybookLogger.js).
// ======================================================================
const express = require('express');
const moment = require('moment-timezone');
const { LostEnquiry, REASONS, STATUSES } = require('./enquiryModel');
const productModel = require('./product');
const Client = require('./client');
const userModel = require('./users');
const BuyNeed = require('./buyListModel');
const { keyOf } = require('./stockCalc');   // one key for all the names of an item (see Item names page)

const router = express.Router();
const TZ = 'Asia/Kolkata';
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
const isId = v => /^[a-f\d]{24}$/i.test(String(v || ''));
const S = v => String(v == null ? '' : v);
const list = v => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const text = (v, max) => S(v).replace(/\s+/g, ' ').trim().slice(0, max);
const num = v => { const n = Number(S(v).replace(/[,₹\s]/g, '')); return S(v).trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined; };
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(S(s)) && moment.tz(s, 'YYYY-MM-DD', true, TZ).isValid();
const reasonLabel = Object.fromEntries(REASONS.map(r => [r.key, r.label]));
const statusLabel = Object.fromEntries(STATUSES.map(s => [s.key, s.label]));

// ---------- Read the add / edit form ----------
function readForm(body) {
  const names = list(body['itemName[]']), qtys = list(body['itemQty[]']);
  const ours = list(body['itemOurRate[]']), wanted = list(body['itemWantedRate[]']);
  const items = names.map((n, i) => ({ name: text(n, 80), qty: num(qtys[i]), ourRate: num(ours[i]), wantedRate: num(wanted[i]) }))
    .filter(it => it.name).slice(0, 30);
  const reasons = [...new Set(list(body['reasons[]']).concat(list(body.reasons)).map(S))].filter(k => reasonLabel[k]);
  const when = moment.tz(S(body.at), 'YYYY-MM-DDTHH:mm', true, TZ);
  return {
    name: text(body.name, 80),
    phone: S(body.phone).replace(/[^\d+]/g, '').slice(0, 15),
    site: text(body.site, 120),
    items,
    reasons,
    note: text(body.note, 500),
    followUpOn: isDay(body.followUpOn) ? moment.tz(body.followUpOn, 'YYYY-MM-DD', TZ).toDate() : undefined,
    at: when.isValid() && when.isBefore(moment().add(1, 'day')) ? when.toDate() : undefined
  };
}
// Name and phone are optional: a walk-in customer often leaves without giving them
const problemWith = f =>
  !f.items.length && !f.note ? 'Please write what they asked for.'
  : !f.reasons.length ? 'Please tick why they did not take it.'
  : '';
const summaryText = f => ([f.name, f.phone].filter(Boolean).join(' · ') || 'Walk-in customer') +
  (f.items.length ? ' · ' + f.items.map(i => i.name + (i.qty ? ' ×' + i.qty : '')).join(', ') : '') +
  (f.reasons.length ? ' · ' + f.reasons.map(k => reasonLabel[k]).join(', ') : '');

// Back to the page with the same filters (only our own page)
const backTo = (req, extra) => {
  const b = S(req.body.back);
  const base = /^\/enquiries(\?[^\s#]*)?(#[\w-]*)?$/.test(b) ? b : '/enquiries';
  if (!extra) return base;
  const [p, h] = base.split('#');   // the query goes before the #list part
  return p + (p.includes('?') ? '&' : '?') + extra + (h ? '#' + h : '');
};
const refuse = (req, res, msg) => { res.locals.skipDaybook = true; res.redirect(backTo(req, 'msg=' + encodeURIComponent(msg))); };

// ---------- Period from the query ----------
function periodOf(q) {
  const today = moment.tz(TZ).startOf('day');
  const fyStart = moment.tz([today.month() >= 3 ? today.year() : today.year() - 1, 3, 1], TZ);
  const presets = {
    month: [today.clone().startOf('month'), today, 'This month'],
    lastmonth: [today.clone().subtract(1, 'month').startOf('month'), today.clone().subtract(1, 'month').endOf('month').startOf('day'), 'Last month'],
    '30d': [today.clone().subtract(29, 'days'), today, 'Last 30 days'],
    '3m': [today.clone().subtract(3, 'months').add(1, 'day'), today, '3 months'],
    fy: [fyStart, today, 'This FY'],
    all: [null, today, 'All time']
  };
  let key = presets[q.range] ? q.range : (isDay(q.start) || isDay(q.end) ? 'custom' : '30d');
  let start, end, label;
  if (key === 'custom') {
    start = isDay(q.start) ? moment.tz(q.start, TZ) : null;
    end = isDay(q.end) ? moment.tz(q.end, TZ) : today;
    if (start && start.isAfter(end)) [start, end] = [end, start];
    label = (start ? start.format('D MMM YYYY') : 'Start') + ' – ' + end.format('D MMM YYYY');
  } else [start, end, label] = presets[key];
  const endEx = end.clone().add(1, 'day');
  const days = start ? endEx.diff(start, 'days') : null;
  const prev = start ? [start.clone().subtract(days, 'days'), start.clone()] : null;
  return { key, label, start, endEx, prev, startStr: start ? start.format('YYYY-MM-DD') : '', endStr: end.format('YYYY-MM-DD'),
    presets: Object.entries(presets).map(([k, p]) => ({ key: k, label: p[2] })) };
}

// ---------- Page ----------
router.get('/enquiries', isLoggedIn, async (req, res) => {
  try {
    const P = periodOf(req.query);
    const statusF = STATUSES.some(s => s.key === req.query.status) ? req.query.status : '';
    const reasonF = reasonLabel[req.query.reason] ? req.query.reason : '';
    const range = P.start ? { $gte: P.start.toDate(), $lt: P.endEx.toDate() } : { $lt: P.endEx.toDate() };
    const today = moment.tz(TZ).startOf('day');

    const [inPeriod, prevCount, dueFollowUps, products, users, buyOpen] = await Promise.all([
      LostEnquiry.find({ at: range }).sort({ at: -1 }).lean(),
      P.prev ? LostEnquiry.countDocuments({ at: { $gte: P.prev[0].toDate(), $lt: P.prev[1].toDate() } }) : Promise.resolve(null),
      LostEnquiry.find({ status: 'open', followUpOn: { $lt: today.clone().add(1, 'day').toDate() } }).sort({ followUpOn: 1 }).limit(50).lean(),
      productModel.find({}).select('itemName rentPrice totalQuantity workingQuantity').lean(),
      userModel.find({}).select('fullname username').lean(),
      BuyNeed.find({ done: false }).select('name').lean()
    ]);
    const onBuyList = new Set(buyOpen.map(b => keyOf(b.name)));

    // Old customers: phone already on a client
    const phones = [...new Set(inPeriod.concat(dueFollowUps).map(e => e.phone).filter(p => p && p.length >= 6))];
    const known = new Set((phones.length ? await Client.find({ phone: { $in: phones } }).select('phone').lean() : []).map(c => S(c.phone)));
    const userName = new Map(users.map(u => [S(u._id), S(u.fullname || u.username).trim() || 'Someone']));

    // ---- Summary of the period (all statuses) ----
    const total = inPeriod.length;
    const byReason = REASONS.map(r => ({ key: r.key, label: r.label, icon: r.icon, count: inPeriod.filter(e => (e.reasons || []).includes(r.key)).length }))
      .filter(r => r.count).sort((a, b) => b.count - a.count);
    const counts = { open: 0, won: 0, lost: 0 };
    inPeriod.forEach(e => { counts[e.status || 'open']++; });

    // Product info by item key (any of the item's names), to show what we own
    const prodByName = new Map();
    products.forEach(p => { const k = keyOf(p.itemName); if (k && !prodByName.has(k)) prodByName.set(k, p); });

    // Items asked for that we did not have (not available / not enough)
    const shortMap = new Map();
    // Items people found costly
    const priceMap = new Map();
    for (const e of inPeriod) {
      const rs = e.reasons || [];
      const short = rs.includes('not_available') || rs.includes('short_qty');
      const costly = rs.includes('price');
      for (const it of e.items || []) {
        const k = keyOf(it.name);
        if (!k) continue;
        const known = prodByName.get(k);
        const shown = known ? known.itemName : it.name;   // the item list's name when it is a known item
        if (short) {
          if (!shortMap.has(k)) shortMap.set(k, { key: k, name: shown, times: 0, qty: 0, last: null });
          const s = shortMap.get(k);
          s.times++; s.qty += Number(it.qty) || 0;
          if (!s.last || e.at > s.last) s.last = e.at;
        }
        if (costly) {
          if (!priceMap.has(k)) priceMap.set(k, { key: k, name: shown, times: 0, our: [], wanted: [] });
          const p = priceMap.get(k);
          p.times++;
          if (it.ourRate > 0) p.our.push(it.ourRate);
          if (it.wantedRate > 0) p.wanted.push(it.wantedRate);
        }
      }
    }
    const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
    const shortItems = [...shortMap.values()].map(s => {
      const p = prodByName.get(s.key);
      return Object.assign(s, { owned: p ? Number(p.totalQuantity) || 0 : null, working: p ? Number(p.workingQuantity) || 0 : null, inList: !!p, onBuyList: onBuyList.has(s.key) });
    }).sort((a, b) => b.times - a.times || b.qty - a.qty).slice(0, 15);
    const costlyItems = [...priceMap.values()].map(p => {
      const prod = prodByName.get(p.key);
      const our = avg(p.our) != null ? avg(p.our) : (prod && Number(prod.rentPrice)) || null;
      const wanted = avg(p.wanted);
      return { name: p.name, times: p.times, our, wanted, gap: our && wanted ? (our - wanted) / our * 100 : null, ourFromList: !p.our.length && our != null };
    }).sort((a, b) => b.times - a.times).slice(0, 15);

    // ---- The list (filtered) ----
    const rows = inPeriod.filter(e => (!statusF || (e.status || 'open') === statusF) && (!reasonF || (e.reasons || []).includes(reasonF)));
    const view = e => ({
      id: S(e._id),
      at: e.at,
      atText: moment(e.at).tz(TZ).format('D MMM YYYY, h:mm a'),
      atInput: moment(e.at).tz(TZ).format('YYYY-MM-DDTHH:mm'),
      name: e.name || '', phone: e.phone || '', site: e.site || '',
      known: !!(e.phone && known.has(S(e.phone))),
      items: (e.items || []).map(i => ({ name: i.name, qty: i.qty, ourRate: i.ourRate, wantedRate: i.wantedRate })),
      reasons: (e.reasons || []).filter(k => reasonLabel[k]),
      note: e.note || '',
      followUpOn: e.followUpOn ? moment(e.followUpOn).tz(TZ).format('YYYY-MM-DD') : '',
      followText: e.followUpOn ? moment(e.followUpOn).tz(TZ).format('D MMM') : '',
      followLate: e.followUpOn && (e.status || 'open') === 'open' ? today.diff(moment(e.followUpOn).tz(TZ).startOf('day'), 'days') : null,
      status: e.status || 'open',
      by: e.by ? userName.get(S(e.by)) || 'Someone' : '',
      mine: S(e.by) === S(req.user._id)
    });

    const qs = new URLSearchParams();
    if (P.key === 'custom') { if (P.startStr) qs.set('start', P.startStr); qs.set('end', P.endStr); } else qs.set('range', P.key);
    if (statusF) qs.set('status', statusF);
    if (reasonF) qs.set('reason', reasonF);

    res.render('enquiries', {
      P, statusF, reasonF, REASONS, STATUSES, reasonLabel, statusLabel,
      total, prevCount, counts, byReason, shortItems, costlyItems,
      rows: rows.map(view), due: dueFollowUps.map(view),
      products: products.map(p => ({ name: p.itemName, rate: Number(p.rentPrice) || 0 })).filter(p => p.name).sort((a, b) => a.name.localeCompare(b.name)),
      nowInput: moment.tz(TZ).format('YYYY-MM-DDTHH:mm'),
      todayStr: today.format('YYYY-MM-DD'),
      back: '/enquiries' + (qs.toString() ? '?' + qs.toString() : ''),
      message: text(req.query.msg, 160),
      saved: req.query.saved === '1',
      addedToBuy: req.query.tobuy === '1'
    });
  } catch (e) {
    console.error('enquiries page', e);
    res.status(500).send('Could not open the enquiries page');
  }
});

// ---------- Add ----------
router.post('/enquiries', isLoggedIn, async (req, res) => {
  try {
    const f = readForm(req.body);
    const problem = problemWith(f);
    if (problem) return refuse(req, res, problem);
    await LostEnquiry.create(Object.assign({}, f, { at: f.at || new Date(), by: req.user._id }));
    res.locals.daybookCtx = summaryText(f);
    res.redirect(backTo(req, 'saved=1'));
  } catch (e) {
    console.error('enquiry add', e);
    refuse(req, res, 'Could not save. Please try again.');
  }
});

// ---------- Edit ----------
router.post('/enquiries/:id', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, 'Entry not found.');
    const f = readForm(req.body);
    const problem = problemWith(f);
    if (problem) return refuse(req, res, problem);
    const set = { name: f.name, phone: f.phone, site: f.site, items: f.items, reasons: f.reasons, note: f.note };
    const update = { $set: set };
    if (f.followUpOn) set.followUpOn = f.followUpOn; else update.$unset = { followUpOn: 1 };
    if (f.at) set.at = f.at;
    const done = await LostEnquiry.updateOne({ _id: req.params.id }, update, { runValidators: true });
    if (!done.matchedCount) return refuse(req, res, 'Entry not found.');
    res.locals.daybookCtx = summaryText(f);
    res.redirect(backTo(req, 'saved=1'));
  } catch (e) {
    console.error('enquiry edit', e);
    refuse(req, res, 'Could not save. Please try again.');
  }
});

// ---------- Status: open / came back / lost ----------
router.post('/enquiries/:id/status', isLoggedIn, async (req, res) => {
  try {
    const status = S(req.body.status);
    if (!isId(req.params.id) || !statusLabel[status]) return refuse(req, res, 'Entry not found.');
    const e = await LostEnquiry.findByIdAndUpdate(req.params.id, { $set: { status, statusAt: new Date() } }, { new: true }).lean();
    if (!e) return refuse(req, res, 'Entry not found.');
    res.locals.daybookCtx = [e.name, e.phone].filter(Boolean).join(' · ') + ' → ' + statusLabel[status];
    res.redirect(backTo(req));
  } catch (e) {
    console.error('enquiry status', e);
    refuse(req, res, 'Could not change it. Please try again.');
  }
});

// ---------- Delete (only by the person who noted it) ----------
router.post('/enquiries/:id/delete', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, 'Entry not found.');
    const e = await LostEnquiry.findById(req.params.id).lean();
    if (!e) return refuse(req, res, 'Entry not found.');
    if (S(e.by) !== S(req.user._id)) return refuse(req, res, 'Only the person who noted it can delete it.');
    await LostEnquiry.deleteOne({ _id: e._id });
    res.locals.daybookCtx = summaryText({ name: e.name, phone: e.phone, items: e.items || [], reasons: e.reasons || [] });
    res.redirect(backTo(req));
  } catch (e) {
    console.error('enquiry delete', e);
    refuse(req, res, 'Could not delete. Please try again.');
  }
});

module.exports = router;
