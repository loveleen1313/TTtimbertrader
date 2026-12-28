// ======================================================================
//  Quotations: rates given to a customer before any receipt is made.
//    /quotations                 the list          /quotations/new        a new one (?copy=<id> starts from an old one)
//    /quotations/<id>/edit       change it         /print/<id>            the paper (A5)
//  The paper stands under /print/ because "WhatsApp PDF" (helper on each computer) and "Print at shop"
//  only know the addresses print, print3 and printsale. Ids are never the same as those of receipts.
// ======================================================================
const express = require('express');
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const Quotation = require('./quotation');
const Product = require('./product');
const User = require('./users');
require('./receiptNumber');   // the counters of all numbers are kept together
const nameCase = require('./nameCase');
const Q = require('../public/javascripts/quote-calc.js');

const router = express.Router();
const TZ = 'Asia/Kolkata', PAGE = 100;
const S = v => String(v == null ? '' : v);
const text = (v, max) => S(v).replace(/\s+/g, ' ').trim().slice(0, max);
const isId = v => /^[a-f\d]{24}$/i.test(S(v));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const safeJson = o => JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ');
const dayText = d => moment.utc(d).format('D MMMM YYYY');
const loggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
class Problem extends Error {}
const STATUS = { waiting: 'Waiting', yes: 'Accepted', no: 'Not taken' };

// Lines for "Terms". # is a number written in the form. on: ticked on a new quotation
const TERMS = [
  { t: 'GST will be applicable on the rent.', on: true },
  { t: 'Transport of the material shall be the responsibility of the customer.', on: true },
  { t: 'Any damage to, or loss of, the material shall be charged to the customer.', on: true },
  { t: 'Material returned after 10:00 AM shall be charged rent for the full day.', on: true },
  { t: 'The security is separate from the rent.', security: true },
  { t: 'Minimum rent period: # days.', n: 15 },
  { t: 'Rent shall be paid every # days.', n: 15 },
  { t: 'This quotation is valid for # days.', n: 15 },
  { t: 'Labour for fixing and removing is not included.' }
];

// Q/26/0001, from 1 January Q/27/0001. Given on saving, from one counter, so two people never get the same number
const now = { date: () => new Date() };   // tests put another date here
async function takeNumber() {
  const yy = moment(now.date()).tz(TZ).format('YY'), Counter = mongoose.model('ReceiptCounter');
  const add = () => Counter.findOneAndUpdate({ _id: 'quote:' + yy }, { $inc: { seq: 1 } }, { new: true, upsert: true }).lean();
  let c; try { c = await add(); } catch (e) { if (e.code !== 11000) throw e; c = await add(); }   // two first ones of the year at the same moment
  return 'Q/' + yy + '/' + String(c.seq).padStart(4, '0');
}

const nameOf = v => (/[A-Z]/.test(v) ? v : nameCase(v));   // "KNA Construction" stays as written, "kna construction" gets capitals
const number = v => { const t = S(v).replace(/[,₹\s]/g, ''); return t === '' ? 0 : Number(t); };
function read(b) {
  const f = {
    name: nameOf(text(b.name, 90)), phone: text(b.phone, 30), address: text(b.address, 160), subject: text(b.subject, 140),
    amounts: b.amounts === true, gst: b.gst === true, gstNo: b.gstNo !== false, cheque: text(b.cheque, 60),
    terms: (Array.isArray(b.terms) ? b.terms : []).map(t => text(t, 240)).filter(Boolean).slice(0, 25)
  };
  if (!f.name) throw new Problem('Please write the name of the customer.');
  if (f.phone) { const d = f.phone.replace(/\D/g, ''); if (/^(91|0)?[6-9]\d{9}$/.test(d)) f.phone = d.slice(-10); else throw new Problem('The mobile number must have 10 digits.'); }
  const day = moment.utc(S(b.date), 'YYYY-MM-DD', true);
  if (!day.isValid()) throw new Problem('Please choose the date.');
  f.date = day.toDate();
  f.deposit = number(b.deposit);
  if (!(f.deposit >= 0 && f.deposit < 1e10)) throw new Problem('Please write the security deposit as a number.');
  const rows = (Array.isArray(b.items) ? b.items : []).slice(0, 60);
  f.items = rows.map((r, i) => {
    r = r || {};
    const it = { name: nameOf(text(r.name, 90)), detail: text(r.detail, 90), qty: number(r.qty), rate: number(r.rate), unit: Object.keys(Q.UNITS).includes(r.unit) ? r.unit : 'pd', a: number(r.a), b: number(r.b), inch: r.inch === true };
    if (!it.name && !S(r.qty).trim() && !S(r.rate).trim() && !it.detail) return null;   // an empty line
    const which = it.name || 'line ' + (i + 1);
    if (!it.name) throw new Problem('Please write the name of the item in line ' + (i + 1) + '.');
    if (!(it.qty >= 0 && it.qty < 1e8)) throw new Problem('Please write the quantity of ' + which + ' as a number.');
    if (!(it.rate > 0 && it.rate < 1e9)) throw new Problem('Please write the rate of ' + which + '.');
    if (!Q.UNITS[it.unit].piece) Object.assign(it, { a: 0, b: 0, inch: false });
    else if (!(it.a >= 0 && it.b >= 0 && it.a < 1e4 && it.b < 1e4) || (it.a > 0) !== (it.b > 0)) throw new Problem('Please write both sizes of ' + which + ', or none.');
    return it;
  }).filter(Boolean);
  if (!f.items.length) throw new Problem('Please write at least one item with its rate.');
  if (!f.amounts) f.gst = false;
  return f;
}

// Everything the paper shows
function paperOf(q) {
  const lines = q.items.map(Q.line), one = list => (new Set(list).size === 1 ? list[0] : '');
  const unit = one(lines.map(l => l.unit.t)), rent = lines.some(l => l.unit.per), qtyLines = lines.filter(l => l.qty), count = one(qtyLines.map(l => l.unit.q));
  return {
    id: S(q._id), no: q.quotationNo, date: dayText(q.date), name: q.name, phone: q.phone, address: q.address, gstNo: q.gstNo, terms: q.terms || [],
    subject: q.subject || (rent ? 'Quotation for material on rent' : 'Quotation'), rent,
    lines, amounts: q.amounts, gst: q.gst, totals: q.amounts ? Q.totals(lines) : [], hasQty: !!qtyLines.length, count,
    unit, head: unit ? (rent ? 'Rent per ' : 'Rate per ') + unit : 'Rate', deposit: q.deposit || 0, words: q.deposit ? 'Rupees ' + Q.words(q.deposit) + ' only' : '', cheque: q.cheque || ''
  };
}
// The same as a WhatsApp message
function textOf(p) {
  const out = ['*QUOTATION* ' + p.no, 'T.T. CONSTRUCTION, Faridabad', 'Date: ' + p.date, '', 'To: *' + p.name + '*', ''];
  p.lines.forEach((l, i) => out.push((i + 1) + '. ' + l.name + (l.detail ? ', ' + l.detail : '') + (l.qty ? ': ' + Q.plain(l.qty) + ' ' + Q.count(l) : '') + '\n    ' + Q.inr(l.rate).replace(' ', '') + ' per ' + l.unit.t + (p.amounts && l.amount ? ' = ' + Q.inr(l.amount).replace(' ', '') : '')));
  p.totals.forEach(t => { out.push('', '*' + t.label + ': ' + Q.inr(t.sum).replace(' ', '') + '*'); if (p.gst) out.push('With 18% GST: ' + Q.inr(t.all).replace(' ', '')); });
  if (p.deposit || p.cheque) out.push('', '*Security:* ' + [p.deposit && Q.inr(p.deposit).replace(' ', ''), p.cheque].filter(Boolean).join(' + '));
  if (p.terms.length) out.push('', '*Terms:*', ...p.terms.map((t, i) => (i + 1) + '. ' + t));
  out.push('', 'T.T. Construction', '8810680117, 9971238816');
  return out.join('\n');
}

router.get('/newquotation', (req, res) => res.redirect('/quotations/new'));   // old addresses
router.get('/quotation', (req, res) => res.redirect('/quotations'));

router.get('/quotations', loggedIn, async (req, res, next) => {
  try {
    const q = text(req.query.q, 60), show = STATUS[req.query.show] ? req.query.show : '', max = Math.min(5000, Math.max(PAGE, parseInt(req.query.max, 10) || 0));
    const where = { hidden: { $ne: true } };
    if (q) {
      const no = /^q?[\s\/-]*(?:(\d{2})[\s\/-]+)?(\d{1,4})$/i.exec(q);   // "12", "26/12" or "Q/26/0012"
      const digits = q.replace(/\D/g, ''), words = /^[\d\s+()-]{6,}$/.test(q) && digits.length >= 6 ? [digits.slice(-10)] : q.split(' ').slice(0, 6);
      where.$or = [{ $and: words.map(w => { const rx = new RegExp(esc(w), 'i'); return { $or: ['name', 'phone', 'address', 'subject', 'quotationNo', 'items.name'].map(f => ({ [f]: rx })) }; }) }];
      if (no) where.$or.push({ quotationNo: new RegExp('^Q/' + (no[1] || '\\d{2}') + '/' + no[2].padStart(4, '0') + '$') });
    }
    const counts = Object.fromEntries((await Quotation.aggregate([{ $match: where }, { $group: { _id: '$status', n: { $sum: 1 } } }])).map(c => [c._id, c.n]));
    if (show) where.status = show;
    const list = await Quotation.find(where).sort({ _id: -1 }).limit(max + 1).lean();
    const users = new Map((await User.find({ _id: { $in: list.map(x => x.by).filter(Boolean) } }).select('fullname username').lean()).map(u => [S(u._id), u.fullname || u.username]));
    const gone = isId(req.query.deleted) ? await Quotation.findOne({ _id: req.query.deleted, hidden: true }).select('quotationNo name').lean() : null;
    const link = o => { const u = new URLSearchParams(); Object.entries(Object.assign({ q, show }, o)).forEach(([k, v]) => v && u.set(k, v)); const s = u.toString(); return '/quotations' + (s ? '?' + s : ''); };
    res.render('quotations/list', { q, show, STATUS, counts, link, more: list.length > max ? max + PAGE : 0, gone: gone && { id: S(gone._id), no: gone.quotationNo, name: gone.name },
      list: list.slice(0, max).map(x => ({ id: S(x._id), no: x.quotationNo, date: moment.utc(x.date).format('D MMM YYYY'), name: x.name, phone: x.phone, status: x.status, items: x.items.map(i => i.name), by: users.get(S(x.by)) || '' })) });
  } catch (e) { next(e); }
});

async function form(res, q, edit) {
  // Items to choose from: what was quoted before (with its last rate), then the item list
  const seen = new Map();
  (await Quotation.find({ hidden: { $ne: true } }).sort({ _id: -1 }).limit(200).select('items').lean()).forEach(x => x.items.forEach(i => { const k = i.name.toLowerCase(); if (!seen.has(k)) seen.set(k, { name: i.name, detail: i.detail, rate: i.rate, unit: i.unit, a: i.a, b: i.b, inch: i.inch }); }));
  (await Product.find({}).select('itemName rentPrice').lean()).forEach(p => { const n = text(p.itemName, 90), k = n.toLowerCase(); if (n && !seen.has(k)) seen.set(k, Object.assign({ name: n }, p.rentPrice > 0 ? { rate: p.rentPrice, unit: 'pd' } : {})); });
  const data = {
    id: edit ? S(q._id) : '', no: edit ? q.quotationNo : '', key: S(new mongoose.Types.ObjectId()), terms: TERMS, known: [...seen.values()],
    q: q && { date: edit ? moment.utc(q.date).format('YYYY-MM-DD') : '', name: edit ? q.name : '', phone: edit ? q.phone : '', address: edit ? q.address : '', subject: q.subject, items: q.items, amounts: q.amounts, gst: q.gst, deposit: q.deposit, cheque: q.cheque, terms: q.terms, gstNo: q.gstNo },
    today: moment(now.date()).tz(TZ).format('YYYY-MM-DD')
  };
  res.render('quotations/form', { data: safeJson(data), edit: edit ? q.quotationNo : '', id: data.id, copy: !edit && q ? q.quotationNo : '' });
}
const alive = async id => (isId(id) ? Quotation.findOne({ _id: id, hidden: { $ne: true } }).lean() : null);
router.get('/quotations/new', loggedIn, async (req, res, next) => { try { await form(res, await alive(req.query.copy), false); } catch (e) { next(e); } });
router.get('/quotations/:id/edit', loggedIn, async (req, res, next) => {
  try { const q = await alive(req.params.id); return q ? await form(res, q, true) : res.redirect('/quotations'); } catch (e) { next(e); }
});

const change = (path, work) => router.post(path, loggedIn, async (req, res) => {
  try {
    const old = req.params.id === undefined ? null : isId(req.params.id) && await Quotation.findById(req.params.id).lean();
    if (old === false || (req.params.id !== undefined && (!old || (old.hidden && !/restore$/.test(path))))) throw new Problem('This quotation was not found. It may be deleted.');
    const q = await work(req, old, res);
    if (!res.locals.daybookCtx) res.locals.daybookCtx = q.quotationNo + ' · ' + q.name;
    res.json({ id: S(q._id), no: q.quotationNo });
  } catch (e) {
    if (!(e instanceof Problem)) console.error('quotations', path, e);
    res.locals.skipDaybook = true;
    res.status(e instanceof Problem ? 400 : 500).json({ error: e instanceof Problem ? e.message : 'It was not saved. Please try again.' });
  }
});
change('/quotations', async (req, old, res) => {
  const f = read(req.body), key = isId(req.body.key) ? S(req.body.key) : '';
  const before = key && await Quotation.findOne({ key }).lean();
  if (before) {   // the internet went away after saving and Save was pressed again: keep one, with what is written now
    res.locals.skipDaybook = true;
    return Quotation.findByIdAndUpdate(before._id, { $set: f }, { new: true, runValidators: true }).lean();
  }
  return Quotation.create(Object.assign(f, { key, quotationNo: await takeNumber(), by: req.user._id }));
});
change('/quotations/:id', async (req, old) => Quotation.findByIdAndUpdate(old._id, { $set: read(req.body) }, { new: true, runValidators: true }).lean());
change('/quotations/:id/status', async (req, old, res) => {
  const s = S(req.body.status); if (!STATUS[s]) throw new Problem('Please choose one of the list.');
  res.locals.daybookCtx = old.quotationNo + ' · ' + old.name + ' · ' + STATUS[s];
  return Quotation.findByIdAndUpdate(old._id, { $set: { status: s } }, { new: true }).lean();
});
change('/quotations/:id/delete', async (req, old) => Quotation.findByIdAndUpdate(old._id, { $set: { hidden: true } }, { new: true }).lean());
change('/quotations/:id/restore', async (req, old) => Quotation.findByIdAndUpdate(old._id, { $set: { hidden: false } }, { new: true }).lean());

// The paper. Open without login, like the bills: the link can be sent to the customer
router.get('/print/:id', async (req, res, next) => {
  try {
    const q = isId(req.params.id) && await Quotation.findById(req.params.id).lean();
    if (!q) return next();   // a receipt
    if (q.hidden) return res.status(404).send('This quotation was deleted.');
    const p = paperOf(q);
    res.render('quotations/paper', { p, Q, message: textOf(p), staff: req.isAuthenticated() && req.query.pdf !== '1' });
  } catch (e) { next(e); }
});

module.exports = router;
Object.assign(module.exports, { paperOf, textOf, now, TERMS });
