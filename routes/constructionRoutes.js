// ======================================================================
//  TT Construction company (/construction…): enquiries, estimates, sites, labour, contractors, material, money, rate list.
//  Private: only the logins in routes/access.js ('construction'); everyone else gets the normal Not Found page.
//  A separate business: nothing here goes to the rental money (moneyinandout), its stock or the Daybook.
// ======================================================================
const express = require('express');
const moment = require('moment-timezone');
const bodyParser = require('body-parser');   // comes with express
const access = require('./access');
const C = require('./constructionModels');
const { COMPANY, DEFAULT, FLOORS, rateFor, stagesOf } = require('./constructionRates');
const { CHECKS, concreteDays, materialNeed } = require('./constructionChecks');
const { Setting, Lead, Estimate, Site, Worker, WorkDay, Work, Supplier, Purchase, Use, Money, Diary, Photo, MODES, MONEY_KINDS, EXPENSE_TYPES, LEAD_STATUS, SITE_STATUS, nameKey } = C;

const router = express.Router();
const only = access.only('construction');
const BASE = '/construction', TZ = 'Asia/Kolkata', GST = 0.18;

// ---------- reading what was typed ----------
const S = v => String(v == null ? '' : v);
const isId = v => /^[a-f\d]{24}$/i.test(S(v));
const text = (v, max) => S(v).replace(/\s+/g, ' ').trim().slice(0, max || 200);
const long = (v, max) => S(v).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max || 2000);
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const num = v => { const t = S(v).replace(/[,\s₹]/g, ''); const n = Number(t); return t !== '' && Number.isFinite(n) && n >= 0 && n < 1e10 ? r2(n) : undefined; };
const arr = v => (Array.isArray(v) ? v : v == null ? [] : [v]);
const has = v => S(v).trim() !== '';
const today = () => moment.tz(TZ).format('YYYY-MM-DD');
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(S(v)) && moment(S(v), 'YYYY-MM-DD', true).isValid();
const dayOr = (v, other) => (isDay(v) ? S(v) : other);
const mode = v => (MODES[v] ? v : 'cash');
const pick = (v, list, other) => (list.includes(v) ? v : other);
class Say extends Error {}                       // a mistake to tell the person, not a fault of the server
const need = (ok, msg) => { if (!ok) throw new Say(msg); };
const amountOf = v => { const n = num(v); need(n > 0, 'Please write the amount.'); return n; };

// ---------- showing ----------
const INR = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const qn = n => INR.format(r2(n));
const rs = n => (r2(n) < 0 ? '−₹' : '₹') + INR.format(Math.abs(r2(n)));
const short = n => { const a = Math.abs(n), s = n < 0 ? '−₹' : '₹', f = x => String(Math.round(x * 100) / 100); return a >= 1e7 ? s + f(a / 1e7) + ' crore' : a >= 1e5 ? s + f(a / 1e5) + ' lakh' : rs(Math.round(n)); };
const fmtDay = d => (isDay(d) ? moment(d, 'YYYY-MM-DD').format('D MMM YYYY') : '');
const dm = d => (isDay(d) ? moment(d, 'YYYY-MM-DD').format(S(d).slice(0, 4) === today().slice(0, 4) ? 'D MMM' : 'D MMM YYYY') : '');
const estNo = e => 'TTC/' + S(e.day).slice(2, 4) + '/' + String(e.no).padStart(3, '0');
function month(q) {
  const key = /^\d{4}-(0[1-9]|1[0-2])$/.test(S(q)) ? S(q) : today().slice(0, 7), m = moment(key + '-01', 'YYYY-MM-DD'), go = n => m.clone().add(n, 'month').format('YYYY-MM');
  return { key, label: m.format('MMMM YYYY'), prev: go(-1), next: go(1), isCurrent: key === today().slice(0, 7), days: m.daysInMonth(), match: { $gte: key + '-01', $lte: key + '-31' } };
}

async function page(res, view, data) {
  res.render('cn/' + view, Object.assign({ C, COMPANY, FLOORS, MODES, MONEY_KINDS, EXPENSE_TYPES, LEAD_STATUS, SITE_STATUS, rs, qn, short, fmtDay, dm, estNo, today: today(), msg: '', ok: '' }, data));
}
// Back to the page the form was on, with "Saved" or the mistake in words
function back(req, res, fallback, q) {
  const b = S(req.body && req.body.back), base = /^\/construction(\/[\w\-/]*)?(\?[\w\-=&%]*)?(#[\w-]*)?$/.test(b) ? b : fallback;
  const [path, hash] = base.split('#'), clean = path.replace(/([?&])(ok|msg)=[^&]*/g, '$1').replace(/[?&]+$/, '').replace(/\?&/, '?');
  res.redirect(clean + (clean.includes('?') ? '&' : '?') + q + (hash ? '#' + hash : ''));
}
const flash = req => ({ msg: text(req.query.msg, 300), ok: text(req.query.ok, 80) });
// A form that saves: fn returns [where to go, what to say]
const save = (path, fn) => router.post(BASE + path, only, async (req, res) => {
  const home = BASE + (path.split('/:')[0] || '');
  for (const k of Object.keys(req.params)) if (!isId(req.params[k])) return res.status(404).send('Not found');
  try {
    const [to, said] = await fn(req, req.body || {});
    if (req.get('x-json')) return res.json({ ok: true, to, said });
    back(req, res, to || home, 'ok=' + encodeURIComponent(said || 'Saved.'));
  } catch (e) {
    if (!(e instanceof Say) && e.name !== 'ValidationError' && e.name !== 'CastError') throw e;
    const msg = e instanceof Say ? e.message : 'Something typed is not right. Please check it.';
    if (req.get('x-json')) return res.status(400).json({ error: msg });
    back(req, res, home, 'msg=' + encodeURIComponent(msg));
  }
});
const view = (path, fn) => router.get(BASE + path, only, async (req, res, next) => {
  for (const k of Object.keys(req.params)) if (!isId(req.params[k])) return next();
  return fn(req, res, next);
});

// ---------- rate list, numbers ----------
async function rateList() { const s = await Setting.findById('rates').lean(); return s && s.data ? { ...DEFAULT, ...s.data } : DEFAULT; }
async function nextNo(what, Model, filter) {
  const top = await Model.findOne(filter || {}).sort({ no: -1 }).select('no').lean();
  const c = await Setting.findOneAndUpdate({ _id: 'no:' + what }, [{ $set: { seq: { $add: [{ $max: [{ $ifNull: ['$seq', 0] }, (top && top.no) || 0] }, 1] } } }], { new: true, upsert: true });
  return c.seq;
}

// ---------- the money of an estimate ----------
function estimateMath(e) {
  const floors = (e.floors || []).map(f => ({ ...f, amount: r2(f.area * f.rate) })), extras = (e.extras || []).map(x => ({ ...x, amount: r2(x.qty * x.rate) }));
  const house = r2(floors.reduce((a, f) => a + f.amount, 0)), more = r2(extras.reduce((a, x) => a + x.amount, 0)), discount = Math.min(r2(e.discount), house + more);
  const net = r2(house + more - discount), gst = e.gst ? r2(net * GST) : 0;
  return { floors, extras, area: r2(floors.reduce((a, f) => a + f.area, 0)), house, more, sub: r2(house + more), discount, net, gst, total: Math.round(net + gst) };
}

// ---------- the money of every site ----------
//  billed   = stages that are done + extra work (what the customer should have paid by now, with GST if the site has it)
//  cost     = material bought (± moved) + labour days + contractors' bills + site expenses
//  left     = billed without GST − cost
async function siteSums(ids) {
  const at = ids ? { _id: { $in: ids } } : {}, of = ids ? { site: { $in: ids } } : { site: { $ne: null } }, $ = Model => (m, g) => Model.aggregate([{ $match: m }, { $group: g }]);
  const [sites, cash, buys, used, movedIn, days, works] = await Promise.all([
    Site.find(at).lean(),
    $(Money)({ ...of }, { _id: { s: '$site', k: '$kind' }, a: { $sum: '$amount' } }),
    $(Purchase)({ ...of, cancelled: false }, { _id: '$site', a: { $sum: '$total' } }),
    $(Use)({ ...of, kind: 'moved' }, { _id: '$site', a: { $sum: '$value' } }),
    $(Use)(ids ? { toSite: { $in: ids }, kind: 'moved' } : { kind: 'moved' }, { _id: '$toSite', a: { $sum: '$value' } }),
    $(WorkDay)({ ...of }, { _id: '$site', a: { $sum: '$amount' }, n: { $sum: '$part' } }),
    Work.find(of).select('site bills').lean()
  ]);
  const map = rows => new Map(rows.map(r => [S(r._id), r])), B = map(buys), U = map(used), I = map(movedIn), D = map(days), a = (m, id) => (m.get(id) || { a: 0 }).a;
  const K = new Map(cash.map(r => [S(r._id.s) + r._id.k, r.a])), W = new Map();
  works.forEach(w => W.set(S(w.site), (W.get(S(w.site)) || 0) + (w.bills || []).reduce((t, b) => t + (b.amount || 0), 0)));
  return new Map(sites.map(s => {
    const id = S(s._id), g = s.gst ? 1 + GST : 1, done = s.stages.filter(x => x.done), extras = r2(s.extras.reduce((t, x) => t + x.amount, 0));
    const work = r2(done.reduce((t, x) => t + x.amount, 0) + extras), total = r2(s.contract + extras);
    const cost = { material: r2(a(B, id) - a(U, id) + a(I, id)), labour: r2(a(D, id)), contractors: r2(W.get(id) || 0), expenses: r2(K.get(id + 'expense') || 0) };
    cost.total = r2(cost.material + cost.labour + cost.contractors + cost.expenses);
    const received = r2(K.get(id + 'customer') || 0), billed = r2(work * g);
    return [id, { extras, total, totalGst: r2(total * g), work, billed, received, due: r2(billed - received), cost, left: r2(work - cost.total), manDays: (D.get(id) || { n: 0 }).n || 0,
      done: done.length, stages: s.stages.length, next: s.stages.find(x => !x.done) || null }];
  }));
}
const cashInHand = async () => {
  const out = { cash: 0, upi: 0, bank: 0 };
  (await Money.aggregate([{ $group: { _id: { m: '$mode', d: '$dir' }, a: { $sum: '$amount' } } }])).forEach(r => { out[r._id.m] = r2((out[r._id.m] || 0) + (r._id.d === 'in' ? r.a : -r.a)); });
  out.total = r2(out.cash + out.upi + out.bank); return out;
};
const paidBy = async (kind, field) => new Map((await Money.aggregate([{ $match: { kind } }, { $group: { _id: '$' + field, a: { $sum: '$amount' } } }])).map(r => [S(r._id), r.a]));
async function supplierDues() {
  const [list, bought, paid] = await Promise.all([Supplier.find({}).sort({ name: 1 }).lean(), Purchase.aggregate([{ $match: { cancelled: false } }, { $group: { _id: '$supplier', a: { $sum: '$total' }, n: { $sum: 1 }, last: { $max: '$day' } } }]), paidBy('supplier', 'supplier')]);
  const b = new Map(bought.map(x => [S(x._id), x]));
  return list.map(s => { const x = b.get(S(s._id)) || { a: 0, n: 0 }, p = paid.get(S(s._id)) || 0; return { ...s, id: S(s._id), bought: r2(x.a), bills: x.n, last: x.last, paid: r2(p), due: r2(x.a - p) }; });
}
async function workerDues(filter) {
  const [list, earned, paid] = await Promise.all([Worker.find(filter || {}).sort({ active: -1, name: 1 }).lean(), WorkDay.aggregate([{ $group: { _id: '$worker', a: { $sum: '$amount' }, n: { $sum: '$part' }, last: { $max: '$day' } } }]), paidBy('worker', 'worker')]);
  const e = new Map(earned.map(x => [S(x._id), x]));
  return list.map(w => { const x = e.get(S(w._id)) || { a: 0, n: 0 }, p = paid.get(S(w._id)) || 0; return { ...w, id: S(w._id), earned: r2(x.a), days: x.n, last: x.last, paid: r2(p), due: r2(x.a - p) }; });
}
async function workDues(filter) {
  const [list, paid] = await Promise.all([Work.find(filter || {}).populate('site', 'name').sort({ closed: 1, createdAt: -1 }).lean(), paidBy('contractor', 'work')]);
  return list.map(w => { const billed = r2(w.bills.reduce((t, b) => t + (b.amount || 0), 0)), p = r2(paid.get(S(w._id)) || 0), held = w.closed ? 0 : r2(billed * (w.hold || 0) / 100); return { ...w, id: S(w._id), held, siteName: w.site ? w.site.name : '', siteId: w.site ? S(w.site._id) : '', qty: r2(w.bills.reduce((t, b) => t + (b.qty || 0), 0)), billed, paid: p, due: r2(billed - held - p) }; });
}
const plus = list => r2(list.reduce((t, x) => t + Math.max(0, x.due), 0));
const openSites = () => Site.find({ status: { $ne: 'finished' } }).sort({ name: 1 }).select('name status').lean();
async function siteOf(id, msg) { const s = isId(id) ? await Site.findById(id) : null; need(s, msg || 'Please choose the site.'); return s; }
const pay = (req, b, kind, more) => Money.create({ day: dayOr(b.day, today()), dir: MONEY_KINDS[kind].dir, kind, amount: amountOf(b.amount), mode: mode(b.mode), note: text(b.note, 200), by: req.user._id, ...more });

// ====================== The website (main page) ======================
view('', async (req, res) => {
  const [rates, photos, running, people] = await Promise.all([rateList(), Photo.find({ web: true }).sort({ day: -1 }).limit(12).select('work day').lean(),
    Site.find({ status: 'running' }).select('_id').lean(), WorkDay.distinct('worker', { day: today() })]);
  const sums = await siteSums(running.map(s => s._id)), due = [...sums.values()].reduce((t, x) => t + Math.max(0, x.due), 0);
  page(res, 'home', { rates, photos: photos.map(p => ({ id: S(p._id), work: p.work || 'Our work', when: moment(p.day, 'YYYY-MM-DD').format('MMMM YYYY') })), desk: { running: running.length, people: people.length, due: r2(due) } });
});

// ====================== Office: how the business stands today ======================
view('/office', async (req, res) => {
  const t = today(), m = month();
  const [sites, sums, cash, sup, wrk, con, leads, days, mon] = await Promise.all([Site.find({ status: { $ne: 'finished' } }).sort({ status: -1, createdAt: -1 }).lean(), siteSums(), cashInHand(), supplierDues(), workerDues(), workDues(),
    Lead.find({ status: { $nin: ['won', 'lost'] } }).sort({ callOn: 1, createdAt: -1 }).lean(), WorkDay.find({ day: t }).select('site worker part').lean(),
    Money.aggregate([{ $match: { day: m.match } }, { $group: { _id: '$dir', a: { $sum: '$amount' } } }])]);
  const here = new Map(); days.forEach(d => here.set(S(d.site), (here.get(S(d.site)) || 0) + 1));
  const due = sites.map(s => ({ id: S(s._id), name: s.name, due: sums.get(S(s._id)).due })).filter(x => x.due > 0).sort((a, b) => b.due - a.due);
  const finishedDue = [...sums].filter(([id, x]) => x.due > 0 && !sites.some(s => S(s._id) === id)).reduce((a, [, x]) => a + x.due, 0);
  page(res, 'office', { tab: 'office', ...flash(req), cash, m, mon: Object.fromEntries(mon.map(x => [x._id, x.a])),
    sites: sites.map(s => ({ ...s, id: S(s._id), sum: sums.get(S(s._id)), here: here.get(S(s._id)) || 0 })), due, toGet: r2(due.reduce((a, x) => a + x.due, 0) + finishedDue), finishedDue: r2(finishedDue),
    owe: { suppliers: plus(sup), workers: plus(wrk), contractors: plus(con) }, calls: leads.filter(l => l.callOn && l.callOn <= t), open: leads.length, people: new Set(days.map(d => S(d.worker))).size, concrete: soon(sites, 3), needs: sites.flatMap(s => (s.needs || []).filter(n => !n.done).map(n => ({ ...n, id: S(s._id), site: s.name }))) });
});

// ====================== Enquiries ======================
view('/enquiries', async (req, res) => {
  const show = pick(req.query.show, ['open', 'won', 'lost'], 'open'), counts = { open: 0, won: 0, lost: 0 };
  (await Lead.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])).forEach(r => { counts[r._id === 'won' || r._id === 'lost' ? r._id : 'open'] += r.n; });
  const list = await Lead.find({ status: show === 'open' ? { $nin: ['won', 'lost'] } : show }).sort({ createdAt: -1 }).limit(300).lean();
  const est = await Estimate.find({ lead: { $in: list.map(l => l._id) } }).lean(), t = today();
  if (show === 'open') list.sort((a, b) => S(a.callOn || '9') < S(b.callOn || '9') ? -1 : 1);
  page(res, 'enquiries', { tab: 'enquiries', ...flash(req), show, counts, list: list.map(l => ({ ...l, id: S(l._id), since: moment(l.createdAt).tz(TZ).format('D MMM'), late: !!l.callOn && l.callOn <= t,
    log: l.log.slice(-3).reverse().map(x => ({ text: x.text, at: moment(x.at).tz(TZ).format('D MMM') })), estimates: est.filter(e => S(e.lead) === S(l._id)).map(e => ({ id: S(e._id), no: estNo(e), total: estimateMath(e).total })) })) });
});
save('/enquiries', async (req, b) => {
  const f = { name: text(b.name, 80), phone: text(b.phone, 20), place: text(b.place, 120), plot: num(b.plot), floors: num(b.floors), want: text(b.want, 120), source: text(b.source, 60), note: long(b.note, 600), callOn: dayOr(b.callOn, undefined) };
  need(f.name || f.phone, 'Please write the name or the phone number.');
  if (isId(b.id)) { const l = await Lead.findById(b.id); need(l, 'This enquiry is not there any more.'); Object.assign(l, f); await l.save(); return [BASE + '/enquiries', 'Changes saved.']; }
  await Lead.create({ ...f, by: req.user._id }); return [BASE + '/enquiries', 'Enquiry saved.'];
});
save('/enquiries/:id/log', async (req, b) => {
  const l = await Lead.findById(req.params.id); need(l, 'This enquiry is not there any more.');
  const t = text(b.text, 300), st = pick(b.status, Object.keys(LEAD_STATUS), l.status);
  if (t || st !== l.status) l.log.push({ text: [st !== l.status ? LEAD_STATUS[st] : '', t].filter(Boolean).join(': '), by: req.user._id });
  l.status = st; l.callOn = ['won', 'lost'].includes(st) ? undefined : dayOr(b.callOn, undefined); await l.save(); return [BASE + '/enquiries', 'Saved.'];
});
save('/enquiries/:id/delete', async req => { need(!(await Estimate.exists({ lead: req.params.id })), 'This enquiry has an estimate, so it stays. Choose “Not taken” instead.'); await Lead.deleteOne({ _id: req.params.id }); return [BASE + '/enquiries', 'Enquiry deleted.']; });

// ====================== Estimates ======================
view('/estimates', async (req, res) => {
  const list = await Estimate.find({}).sort({ no: -1 }).limit(400).lean(), rates = await rateList();
  page(res, 'estimates', { tab: 'estimates', ...flash(req), list: list.map(e => ({ ...e, id: S(e._id), math: estimateMath(e), typeName: (rates.packages.find(p => p.key === e.type) || { name: 'Single works' }).name })) });
});
async function estimateForm(res, req, e) { page(res, 'estimateform', { tab: 'estimates', ...flash(req), rates: await rateList(), e }); }
router.get(BASE + '/estimate/new', only, async (req, res) => {
  const q = req.query, l = isId(q.lead) ? await Lead.findById(q.lead).lean() : null, rates = await rateList(), p = rates.packages.find(x => x.key === q.type) || rates.packages.find(x => x.key === 'standard') || rates.packages[0];
  const n = Math.min(6, Math.max(1, Math.round(num(q.floors) || (l && l.floors) || 1))), area = num(q.area) || (l && l.plot ? Math.round(l.plot * 9 * 0.75) : 0) || 1000;
  estimateForm(res, req, { lead: l ? S(l._id) : '', name: l ? l.name : '', phone: l ? l.phone : '', place: l ? l.place : '', type: p ? p.key : '', gst: true, validDays: 30, discount: 0, extras: [], note: '', day: today(),
    floors: Array.from({ length: n }, (x, i) => ({ name: FLOORS[i], area, rate: p ? rateFor(p, i) : 0 })) });
});
view('/estimate/:id/edit', async (req, res, next) => { const e = await Estimate.findById(req.params.id).lean(); return e ? estimateForm(res, req, { ...e, id: S(e._id) }) : next(); });
save('/estimate', async (req, b) => {
  const rates = await rateList(), names = arr(b.floorName), areas = arr(b.floorArea), frates = arr(b.floorRate);
  const floors = b.type ? names.map((n, i) => ({ name: text(n, 40) || 'Floor', area: num(areas[i]) || 0, rate: num(frates[i]) || 0 })).filter(f => f.area > 0) : [];
  const q = arr(b.xQty), u = arr(b.xUnit), r = arr(b.xRate), extras = arr(b.xName).map((n, i) => ({ name: text(n, 120), unit: text(u[i], 20), qty: num(q[i]) || 0, rate: num(r[i]) || 0 })).filter(x => x.name);
  need(text(b.name, 80), 'Please write the customer’s name.'); need(floors.length || extras.length, 'Please write the area of a floor, or add a work.');
  floors.forEach(f => need(f.rate > 0, f.name + ': the rate is missing.')); extras.forEach(x => need(x.qty > 0 && x.rate > 0, x.name + ': write the quantity and the rate.'));
  const f = { day: dayOr(b.day, today()), name: text(b.name, 80), phone: text(b.phone, 20), place: text(b.place, 160), type: rates.packages.some(p => p.key === b.type) ? b.type : '', floors, extras, discount: num(b.discount) || 0, gst: b.gst === '1', validDays: num(b.validDays) || 30, note: long(b.note, 1500) };
  if (isId(b.id)) { const e = await Estimate.findById(b.id); need(e, 'This estimate is not there any more.'); Object.assign(e, f); await e.save(); return [BASE + '/estimate/' + e._id, 'Changes saved.']; }
  const lead = isId(b.lead) ? await Lead.findById(b.lead) : null;
  const e = await Estimate.create({ ...f, no: await nextNo('estimate', Estimate), lead: lead ? lead._id : undefined, by: req.user._id });
  if (lead && !['won', 'lost'].includes(lead.status)) { lead.status = 'estimate'; lead.log.push({ text: 'Estimate ' + estNo(e) + ' made', by: req.user._id }); await lead.save(); }
  return [BASE + '/estimate/' + e._id, 'Estimate saved.'];
});
view('/estimate/:id', async (req, res, next) => {
  const e = await Estimate.findById(req.params.id).lean(); if (!e) return next();
  const rates = await rateList(), pack = rates.packages.find(p => p.key === e.type) || null, math = estimateMath(e);
  page(res, 'estimate', { tab: 'estimates', ...flash(req), e: { ...e, id: S(e._id) }, math, rates, pack, need: materialNeed(math.area), stages: stagesOf(rates, math.total, e.floors.length), site: e.site ? await Site.findById(e.site).select('name').lean() : null });
});
save('/estimate/:id/status', async (req, b) => { await Estimate.updateOne({ _id: req.params.id }, { status: pick(b.status, ['made', 'sent', 'won', 'lost'], 'made') }); return [BASE + '/estimate/' + req.params.id, 'Saved.']; });
save('/estimate/:id/delete', async req => { const e = await Estimate.findById(req.params.id); need(e, 'This estimate is already deleted.'); need(!e.site, 'This estimate has a site, so it stays.'); await Estimate.deleteOne({ _id: e._id }); return [BASE + '/estimates', 'Estimate deleted.']; });
// The customer said yes: the estimate becomes a site with its payment stages
save('/estimate/:id/site', async req => {
  const e = await Estimate.findById(req.params.id); need(e, 'This estimate is not there any more.');
  if (e.site && await Site.exists({ _id: e.site })) return [BASE + '/site/' + e.site, 'This site is already there.'];
  const rates = await rateList(), x = estimateMath(e.toObject()), p = rates.packages.find(k => k.key === e.type);
  const s = await Site.create({ name: e.name + (e.place ? ', ' + e.place.split(',')[0].slice(0, 40) : ''), customer: e.name, phone: e.phone, place: e.place, type: e.type, typeName: p ? p.name : 'Single works', area: x.area, floors: e.floors.length || undefined,
    contract: x.net, gst: e.gst, start: today(), stages: stagesOf(rates, x.net, e.floors.length), estimate: e._id, by: req.user._id });
  e.site = s._id; e.status = 'won'; await e.save();
  if (e.lead) await Lead.updateOne({ _id: e.lead }, { $set: { status: 'won' }, $unset: { callOn: 1 }, $push: { log: { text: 'Site started', by: req.user._id } } });
  return [BASE + '/site/' + s._id, 'The site is ready. Check the payment stages and the start date.'];
});

// ====================== Sites ======================
view('/sites', async (req, res) => {
  const show = pick(req.query.show, ['open', 'finished'], 'open'), list = await Site.find({ status: show === 'finished' ? 'finished' : { $ne: 'finished' } }).sort({ status: -1, createdAt: -1 }).lean(), sums = await siteSums(list.map(s => s._id));
  page(res, 'sites', { tab: 'sites', ...flash(req), show, rates: await rateList(), list: list.map(s => ({ ...s, id: S(s._id), sum: sums.get(S(s._id)) })) });
});
save('/sites', async (req, b) => {
  const rates = await rateList(), p = rates.packages.find(x => x.key === b.type), contract = num(b.contract) || 0;
  const f = { name: text(b.name, 80), customer: text(b.customer, 80), phone: text(b.phone, 20), place: text(b.place, 160), type: p ? p.key : '', typeName: p ? p.name : 'Single works', area: num(b.area), floors: num(b.floors), contract, gst: b.gst === '1', plan: { material: num(b.plMaterial), labour: num(b.plLabour), contractors: num(b.plContractors), expenses: num(b.plExpenses) }, start: dayOr(b.start, undefined), end: dayOr(b.end, undefined), note: long(b.note, 1500) };
  need(f.name, 'Please write a name for the site.');
  if (isId(b.id)) {
    const s = await siteOf(b.id, 'This site is not there any more.'), was = s.contract; Object.assign(s, f);
    if (b.status) s.status = pick(b.status, Object.keys(SITE_STATUS), s.status);
    if (was !== contract && !s.stages.some(x => x.done)) s.stages = stagesOf(rates, contract, f.floors);   // no stage done yet: divide the new amount again
    await s.save(); return [BASE + '/site/' + s._id, was !== contract && s.stages.some(x => x.done) ? 'Saved. The contract amount changed: please check the payment stages.' : 'Changes saved.'];
  }
  const s = await Site.create({ ...f, stages: contract ? stagesOf(rates, contract, f.floors) : [], by: req.user._id }); return [BASE + '/site/' + s._id, 'Site saved.'];
});
save('/site/:id/status', async (req, b) => { const s = await siteOf(req.params.id); s.status = pick(b.status, Object.keys(SITE_STATUS), s.status); if (s.status === 'finished' && !s.end) s.end = today(); await s.save(); return [BASE + '/site/' + s._id, 'Site is now: ' + SITE_STATUS[s.status] + '.']; });
save('/site/:id/delete', async req => {
  const id = req.params.id, used = (await Promise.all([Money, WorkDay, Work, Purchase, Use, Diary].map(M => M.exists({ site: id })).concat(Use.exists({ toSite: id })))).some(Boolean);
  need(!used, 'This site has money, labour or material entries, so it stays. Mark it as finished instead.');
  await Site.deleteOne({ _id: id }); await Estimate.updateMany({ site: id }, { $unset: { site: 1 } }); return [BASE + '/sites', 'Site deleted.'];
});

// What was bought, used, moved and is left at a site, item by item
function materialOf(id, buys, uses) {
  const m = new Map(), at = (k, n, u) => { if (!m.has(k)) m.set(k, { key: k, name: n, unit: u, bought: 0, value: 0, came: 0, used: 0, sent: 0 }); return m.get(k); };
  buys.forEach(p => p.lines.forEach(l => { const x = at(l.key, l.name, l.unit); x.bought += l.qty; x.value += l.qty * l.rate; }));
  uses.forEach(u => { const x = at(u.key, u.name, u.unit); if (S(u.toSite) === id) { x.came += u.qty; x.value += u.value; } else if (u.kind === 'moved') x.sent += u.qty; else x.used += u.qty; });
  return [...m.values()].map(x => ({ ...x, rate: x.bought + x.came > 0 ? x.value / (x.bought + x.came) : 0, left: r2(x.bought + x.came - x.used - x.sent) })).sort((a, b) => a.name.localeCompare(b.name));
}
const materialFor = async id => { const [b, u] = await Promise.all([Purchase.find({ site: id, cancelled: false }).lean(), Use.find({ $or: [{ site: id }, { toSite: id }] }).lean()]); return materialOf(S(id), b, u); };
const TABS = ['overview', 'money', 'material', 'labour', 'contractors', 'quality', 'diary'];
const soon = (sites, days) => { const t = today(), to = moment(t, 'YYYY-MM-DD').add(days, 'day').format('YYYY-MM-DD'), out = [];   // concrete that needs something now
  sites.forEach(s => (s.pours || []).forEach(p => { const d = concreteDays(p), at = { id: S(s._id), site: s.name, what: p.name }; if (d.water >= t && p.day < t) out.push({ ...at, text: 'Keep it wet until ' + dm(d.water), now: true });
    d.steps.forEach(([w, day]) => { if (day >= moment(t, 'YYYY-MM-DD').subtract(2, 'day').format('YYYY-MM-DD') && day <= to) out.push({ ...at, text: w + (day <= t ? ' may be opened now' : ' may be opened on ' + dm(day)), now: day <= t }); }); }));
  return out; };
view('/site/:id', async (req, res, next) => {
  const site = await Site.findById(req.params.id).lean(); if (!site) return next();
  const id = S(site._id), at = { site: site._id }, t = pick(req.query.tab, TABS, 'overview'), d = { money: [], buys: [], uses: [], mats: [], people: [], works: [], diary: [], others: [] };
  const load = [siteSums([site._id])];
  if (t === 'money') load.push(Money.find({ ...at, kind: { $in: ['customer', 'expense', 'contractor'] } }).sort({ day: -1, createdAt: -1 }).populate('work', 'name what').lean().then(x => { d.money = x; }));
  if (t === 'material') load.push(Promise.all([Purchase.find(at).sort({ day: -1, createdAt: -1 }).lean(), Use.find({ $or: [at, { toSite: site._id }] }).sort({ day: -1, createdAt: -1 }).populate('site toSite', 'name').lean(), materialFor(id), openSites()]).then(([b, u, m, o]) => { d.buys = b; d.uses = u.slice(0, 60); d.mats = m; d.others = o.filter(s => S(s._id) !== id); }));
  if (t === 'labour') load.push(WorkDay.aggregate([{ $match: at }, { $group: { _id: '$worker', days: { $sum: '$part' }, hours: { $sum: '$extraHours' }, amount: { $sum: '$amount' }, last: { $max: '$day' } } }, { $sort: { amount: -1 } }]).then(r => Worker.populate(r, { path: '_id', select: 'name trade' })).then(x => { d.people = x; }),
    WorkDay.aggregate([{ $match: at }, { $group: { _id: '$day', n: { $sum: 1 }, amount: { $sum: '$amount' } } }, { $sort: { _id: -1 } }, { $limit: 14 }]).then(x => { d.lastDays = x; }));
  if (t === 'contractors') load.push(workDues(at).then(x => { d.works = x; }), require('./contractorModel').Contractor.find({ hidden: { $ne: true } }).select('name phone works').sort({ name: 1 }).lean().then(x => { d.known = x.filter(c => c.name); }));
  if (t === 'diary') load.push(Diary.find(at).sort({ day: -1, createdAt: -1 }).limit(200).lean().then(async list => { const ph = await Photo.find(at).select('diary web').lean(); d.diary = list.map(n => ({ ...n, id: S(n._id), photos: ph.filter(p => S(p.diary) === S(n._id)).map(p => ({ id: S(p._id), web: p.web })) })); }));
  const [sums] = await Promise.all(load);
  page(res, 'site', { tab: 'sites', ...flash(req), t, site: { ...site, id }, sum: sums.get(id), rates: await rateList(), CHECKS, concreteDays, materialNeed, ...d });
});
// The payment stages, all at once (names, amounts, days)
save('/site/:id/stages', async (req, b) => {
  const s = await siteOf(req.params.id), names = arr(b.name), am = arr(b.amount), done = arr(b.done);
  s.stages = names.map((n, i) => ({ name: text(n, 80), amount: num(am[i]) || 0, done: dayOr(done[i], undefined) })).filter(x => x.name);
  await s.save(); const sum = r2(s.stages.reduce((t, x) => t + x.amount, 0));
  return [BASE + '/site/' + s._id, sum === s.contract ? 'Stages saved.' : 'Stages saved. They add up to ' + rs(sum) + ', the contract is ' + rs(s.contract) + '.'];
});
save('/site/:id/stage/:sid', async (req, b) => {
  const s = await siteOf(req.params.id), x = s.stages.id(req.params.sid); need(x, 'This stage is not there any more.');
  x.done = b.undo ? undefined : dayOr(b.day, today()); await s.save(); return [BASE + '/site/' + s._id, b.undo ? 'The stage is open again.' : x.name + ' is done. Ask the customer for ' + rs(x.amount * (s.gst ? 1 + GST : 1)) + '.'];
});
save('/site/:id/extra', async (req, b) => { const s = await siteOf(req.params.id); need(text(b.name), 'Please write what the extra work is.'); s.extras.push({ day: dayOr(b.day, today()), name: text(b.name, 160), amount: amountOf(b.amount), agreed: b.agreed === '1' }); await s.save(); return [BASE + '/site/' + s._id, 'Extra work saved.']; });
save('/site/:id/extra/:xid/agreed', async req => { const s = await siteOf(req.params.id), x = s.extras.id(req.params.xid); need(x, 'This extra work is not there any more.'); x.agreed = true; await s.save(); return [BASE + '/site/' + s._id, 'Saved: the customer has agreed.']; });
// Concreting: the days for water and shuttering come by themselves
save('/site/:id/pour', async (req, b) => { const s = await siteOf(req.params.id); need(text(b.name), 'Please write what was filled, like “Slab, 1st floor”.'); s.pours.push({ day: dayOr(b.day, today()), name: text(b.name, 100), kind: pick(b.kind, ['slab', 'column'], 'slab'), cement: pick(b.cement, ['opc', 'ppc'], 'ppc'), wide: b.wide === '1' }); await s.save(); return [BASE + '/site/' + s._id + '?tab=quality', 'Saved. The days for water and shuttering are in the list.']; });
save('/site/:id/pour/:pid/delete', async req => { const s = await siteOf(req.params.id); s.pours.pull({ _id: req.params.pid }); await s.save(); return [BASE + '/site/' + s._id + '?tab=quality', 'Entry deleted.']; });
save('/site/:id/need', async (req, b) => { const s = await siteOf(req.params.id); need(text(b.text), 'Please write what is needed.'); s.needs.push({ day: today(), text: text(b.text, 200), kind: pick(b.kind, ['material', 'work'], 'material') }); await s.save(); return [BASE + '/site/' + s._id, 'Added.']; });
save('/site/:id/need/:nid/done', async req => { const s = await siteOf(req.params.id), x = s.needs.id(req.params.nid); need(x, 'This line is not there any more.'); x.done = today(); await s.save(); return [BASE + '/site/' + s._id, 'Done: ' + x.text]; });
save('/site/:id/check', async (req, b) => {
  const s = await siteOf(req.params.id), [g, i] = S(b.k).split('.').map(Number); need(CHECKS[g] && CHECKS[g][1][i], 'This check is not known.');
  const k = g + '.' + i; s.checks = s.checks.filter(c => c.k !== k); if (b.on === '1') s.checks.push({ k, day: today() }); await s.save(); return [BASE + '/site/' + s._id + '?tab=quality', 'Saved.'];
});
save('/site/:id/extra/:xid/delete', async req => { const s = await siteOf(req.params.id); s.extras.pull({ _id: req.params.xid }); await s.save(); return [BASE + '/site/' + s._id, 'Extra work deleted.']; });
save('/site/:id/use', async (req, b) => {
  const s = await siteOf(req.params.id), x = (await materialFor(s._id)).find(m => m.key === S(b.key)), q = num(b.qty); need(x, 'Please choose the material.'); need(q > 0, 'Please write how much.');
  need(q <= x.left + 1e-9, 'Only ' + qn(x.left) + ' ' + x.unit + ' of ' + x.name + ' is left here.');
  const moved = b.kind === 'moved', to = moved ? await siteOf(b.toSite, 'Please choose where it goes.') : null; need(!moved || S(to._id) !== S(s._id), 'Please choose another site.');
  await Use.create({ day: dayOr(b.day, today()), kind: moved ? 'moved' : 'used', site: s._id, toSite: to ? to._id : undefined, key: x.key, name: x.name, unit: x.unit, qty: q, value: r2(q * x.rate), note: text(b.note, 200), by: req.user._id });
  return [BASE + '/site/' + s._id + '?tab=material', moved ? qn(q) + ' ' + x.unit + ' sent to ' + to.name + '.' : 'Saved.'];
});
save('/site/:id/use/:uid/delete', async req => { await Use.deleteOne({ _id: req.params.uid, site: req.params.id }); return [BASE + '/site/' + req.params.id + '?tab=material', 'Entry deleted.']; });
// What the customer has to pay and has paid: to print or send
view('/site/:id/statement', async (req, res, next) => {
  const s = await Site.findById(req.params.id).lean(); if (!s) return next();
  page(res, 'statement', { tab: 'sites', ...flash(req), site: { ...s, id: S(s._id) }, sum: (await siteSums([s._id])).get(S(s._id)), paid: await Money.find({ site: s._id, kind: 'customer' }).sort({ day: 1, createdAt: 1 }).lean(), g: s.gst ? GST : 0 });
});

// How the work goes on, without money: to print or send to the customer
view('/site/:id/report', async (req, res, next) => {
  const s = await Site.findById(req.params.id).lean(); if (!s) return next();
  const to = dayOr(req.query.to, today()), from = dayOr(req.query.from, moment(to, 'YYYY-MM-DD').subtract(6, 'day').format('YYYY-MM-DD')), at = { site: s._id, day: { $gte: from, $lte: to } };
  const [notes, photos, people] = await Promise.all([Diary.find({ ...at, work: { $ne: 'Papers & drawings' } }).sort({ day: 1, createdAt: 1 }).lean(), Photo.find({ ...at, work: { $ne: 'Papers & drawings' } }).sort({ day: -1 }).limit(8).select('work day').lean(), WorkDay.aggregate([{ $match: at }, { $group: { _id: '$day', n: { $sum: 1 } } }])]);
  page(res, 'report', { tab: 'sites', ...flash(req), site: { ...s, id: S(s._id) }, from, to, notes, photos: photos.map(p => ({ id: S(p._id), work: p.work, day: p.day })), people: new Map(people.map(p => [p._id, p.n])), CHECKS });
});

// ---------- diary and photos ----------
save('/site/:id/diary', async (req, b) => {
  const s = await siteOf(req.params.id); need(text(b.text) || b.photos === '1', 'Please write what was done, or add a photo.');
  const n = await Diary.create({ site: s._id, day: dayOr(b.day, today()), work: pick(b.work, C.WORKS, ''), text: long(b.text, 1500), by: req.user._id }); return [S(n._id), 'Saved.'];
});
save('/diary/:id/delete', async req => { const n = await Diary.findById(req.params.id); need(n, 'This entry is already deleted.'); await Photo.deleteMany({ diary: n._id }); await Diary.deleteOne({ _id: n._id }); return [BASE + '/site/' + n.site + '?tab=diary', 'Entry deleted.']; });
router.post(BASE + '/diary/:id/photo', only, bodyParser.raw({ type: 'image/jpeg', limit: '700kb' }), async (req, res) => {
  const n = isId(req.params.id) ? await Diary.findById(req.params.id) : null, jpg = req.body;
  if (!n) return res.status(404).json({ error: 'This entry is not there any more.' });
  if (!Buffer.isBuffer(jpg) || jpg.length < 100 || jpg.readUIntBE(0, 3) !== 0xffd8ff) return res.status(400).json({ error: 'This is not a photo.' });
  if (await Photo.countDocuments({ diary: n._id }) >= 10) return res.status(400).json({ error: 'Not more than 10 photos in one entry.' });
  const p = await Photo.create({ diary: n._id, site: n.site, work: n.work, day: n.day, jpg, by: req.user._id }); res.json({ id: S(p._id) });
});
view('/photo/:id', async (req, res, next) => { const p = await Photo.findById(req.params.id).lean(); if (!p) return next(); res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' }).send(p.jpg.buffer || p.jpg); });
save('/photo/:id/web', async (req, b) => { await Photo.updateOne({ _id: req.params.id }, { web: b.web === '1' }); return [BASE + '/sites', b.web === '1' ? 'The photo is now on the main page.' : 'The photo is off the main page.']; });
save('/photo/:id/delete', async req => { await Photo.deleteOne({ _id: req.params.id }); return [BASE + '/sites', 'Photo deleted.']; });

// ---------- contractors' work at a site ----------
save('/site/:id/work', async (req, b) => {
  const s = await siteOf(req.params.id), f = { name: text(b.name, 80), phone: text(b.phone, 20), what: text(b.what, 160), unit: pick(b.unit, C.WORK_UNITS, 'full job'), rate: num(b.rate), hold: Math.min(50, num(b.hold) || 0) }; need(f.name, 'Please write the contractor’s name.'); need(f.rate > 0, 'Please write the rate.');
  if (isId(b.id)) { await Work.updateOne({ _id: b.id, site: s._id }, { ...f, closed: b.closed === '1' }); return [BASE + '/site/' + s._id + '?tab=contractors', 'Changes saved. Bills already written keep their amount.']; }
  await Work.create({ ...f, site: s._id, by: req.user._id }); return [BASE + '/site/' + s._id + '?tab=contractors', 'Work saved.'];
});
save('/work/:id/bill', async (req, b) => {
  const w = await Work.findById(req.params.id); need(w, 'This work is not there any more.'); const qty = num(b.qty); need(qty > 0, 'Please write the measurement.');
  w.bills.push({ day: dayOr(b.day, today()), qty, amount: r2(qty * w.rate), note: text(b.note, 160) }); await w.save(); return [BASE + '/site/' + w.site + '?tab=contractors', 'Measurement saved: ' + rs(qty * w.rate) + '.'];
});
save('/work/:id/bill/:bid/delete', async req => { const w = await Work.findById(req.params.id); need(w, 'This work is not there any more.'); w.bills.pull({ _id: req.params.bid }); await w.save(); return [BASE + '/site/' + w.site + '?tab=contractors', 'Measurement deleted.']; });
save('/work/:id/pay', async (req, b) => { const w = await Work.findById(req.params.id); need(w, 'This work is not there any more.'); await pay(req, b, 'contractor', { work: w._id, site: w.site }); return [BASE + '/site/' + w.site + '?tab=contractors', 'Payment to ' + w.name + ' saved.']; });
save('/work/:id/delete', async req => { const w = await Work.findById(req.params.id); need(w, 'This work is already deleted.'); need(!w.bills.length && !(await Money.exists({ work: w._id })), 'This work has measurements or payments, so it stays.'); await Work.deleteOne({ _id: w._id }); return [BASE + '/site/' + w.site + '?tab=contractors', 'Work deleted.']; });

// ====================== Labour ======================
view('/labour', async (req, res) => {
  const sites = await openSites(), day = dayOr(req.query.day, today()), site = sites.find(s => S(s._id) === S(req.query.site)) || sites[0] || null, [people, days] = await Promise.all([workerDues(), WorkDay.find({ day }).populate('site', 'name').lean()]);
  const go = n => moment(day, 'YYYY-MM-DD').add(n, 'day').format('YYYY-MM-DD'), sid = site ? S(site._id) : '';
  page(res, 'labour', { tab: 'labour', ...flash(req), sites, site, day, prev: go(-1), next: go(1), people: people.map(w => { const mine = days.filter(d => S(d.worker) === w.id), here = mine.find(d => d.site && S(d.site._id) === sid);
    return { ...w, part: here ? here.part : 0, hours: here ? here.extraHours : 0, dayWage: here ? here.wage : w.wage, else: mine.filter(d => d !== here).map(d => (d.part === 0.5 ? 'half day' : d.part ? 'full day' : 'extra hours') + ' at ' + (d.site ? d.site.name : 'another site')).join(', ') }; }) });
});
save('/labour/day', async (req, b) => {
  const s = await siteOf(b.site), day = dayOr(b.day, null); need(day, 'Please choose the day.'); need(day <= today(), 'This day has not come yet.');
  const ids = arr(b.worker).filter(isId), [people, already] = await Promise.all([Worker.find({ _id: { $in: ids } }).lean(), WorkDay.find({ day, worker: { $in: ids } }).lean()]), jobs = []; let n = 0;
  for (const w of people) {
    const id = S(w._id), part = Number(pick(S(b['part_' + id]), ['0', '0.5', '1'], '0')), extraHours = num(b['hours_' + id]) || 0, here = already.find(d => S(d.worker) === id && S(d.site) === S(s._id)), other = already.filter(d => S(d.worker) === id && d !== here).reduce((t, d) => t + d.part, 0);
    need(part + other <= 1, w.name + ' is already written at another site on this day.'); need(extraHours <= 16, w.name + ': the extra hours are not right.');
    if (!part && !extraHours) { if (here) jobs.push({ deleteOne: { filter: { _id: here._id } } }); continue; }
    n++; const wage = here ? here.wage : w.wage; need(wage > 0, w.name + ': write the day wage first (pencil).');
    jobs.push({ updateOne: { filter: { worker: w._id, day, site: s._id }, update: { $set: { part, extraHours, wage, amount: r2(wage * part + extraHours * wage / 8), by: req.user._id } }, upsert: true } });
  }
  if (jobs.length) await WorkDay.bulkWrite(jobs);
  return [BASE + '/labour?day=' + day + '&site=' + s._id, n + (n === 1 ? ' person' : ' people') + ' written at ' + s.name + ' on ' + dm(day) + '.'];
});
save('/workers', async (req, b) => {
  const f = { name: text(b.name, 80), phone: text(b.phone, 20), trade: pick(b.trade, C.TRADES, 'Other'), wage: num(b.wage) || 0, note: text(b.note, 200) }; need(f.name, 'Please write the worker’s name.');
  if (isId(b.id)) { const w = await Worker.findById(b.id); need(w, 'This worker is not there any more.'); Object.assign(w, f, { active: b.active === '1' }); await w.save(); return [BASE + '/labour', 'Changes saved. Days already written keep their wage.']; }
  need(!(await Worker.exists({ name: f.name, phone: f.phone })), f.name + ' is already in the list.'); await Worker.create({ ...f, by: req.user._id }); return [BASE + '/labour', f.name + ' added.'];
});
view('/worker/:id', async (req, res, next) => {
  const m = month(req.query.month), w = (await workerDues({ _id: req.params.id }))[0]; if (!w) return next();
  const [days, paid] = await Promise.all([WorkDay.find({ worker: w._id, day: m.match }).sort({ day: -1 }).populate('site', 'name').lean(), Money.find({ worker: w._id }).sort({ day: -1, createdAt: -1 }).limit(60).lean()]);
  page(res, 'worker', { tab: 'labour', ...flash(req), w, m, days, paid });
});
save('/worker/:id/pay', async (req, b) => { const w = await Worker.findById(req.params.id); need(w, 'This worker is not there any more.'); await pay(req, b, 'worker', { worker: w._id }); return [BASE + '/labour', 'Payment to ' + w.name + ' saved.']; });
save('/worker/:id/delete', async req => { const id = req.params.id; need(!(await WorkDay.exists({ worker: id })) && !(await Money.exists({ worker: id })), 'This worker has days or payments, so the name stays. Take off the tick “Works with us” instead.'); await Worker.deleteOne({ _id: id }); return [BASE + '/labour', 'Worker deleted.']; });

// ====================== Material bought, suppliers ======================
view('/material', async (req, res) => {
  const m = month(req.query.month), [sites, sups, list, known] = await Promise.all([openSites(), supplierDues(), Purchase.find({ day: m.match }).sort({ day: -1, createdAt: -1 }).populate('site', 'name').lean(),
    Purchase.aggregate([{ $match: { cancelled: false } }, { $sort: { day: 1, createdAt: 1 } }, { $unwind: '$lines' }, { $group: { _id: '$lines.key', name: { $last: '$lines.name' }, unit: { $last: '$lines.unit' }, rate: { $last: '$lines.rate' }, day: { $last: '$day' }, from: { $last: '$supplierName' } } }, { $sort: { name: 1 } }])]);
  page(res, 'material', { tab: 'material', ...flash(req), m, sites, chosen: S(req.query.site), sups, list, known: known.map(k => ({ name: k.name, unit: k.unit, rate: k.rate, when: dm(k.day), from: k.from })), total: r2(list.filter(p => !p.cancelled).reduce((t, p) => t + p.total, 0)) });
});
save('/material', async (req, b) => {
  const s = await siteOf(b.site), day = dayOr(b.day, today()), q = arr(b.qty), u = arr(b.unit), r = arr(b.rate), sname = text(b.supplier, 80); need(sname, 'Please write the supplier.');
  const lines = arr(b.item).map((n, i) => ({ name: text(n, 100), unit: pick(u[i], C.UNITS, 'piece'), qty: num(q[i]) || 0, rate: num(r[i]) || 0 })).filter(l => l.name); need(lines.length, 'Please add at least one material.');
  lines.forEach(l => { need(l.qty > 0, l.name + ': write how much.'); l.key = nameKey(l.name) + '|' + l.unit; });
  const extra = num(b.extra) || 0, total = r2(lines.reduce((t, l) => t + r2(l.qty * l.rate), 0) + extra), paid = num(b.paid) || 0; need(paid <= total, 'Paid now is more than the bill.');
  const key = nameKey(sname); need(key, 'Please write the supplier’s name in English letters.');
  const sup = await Supplier.findOneAndUpdate({ key }, { $setOnInsert: { key, name: sname, by: req.user._id } }, { new: true, upsert: true });
  const p = await Purchase.create({ day, site: s._id, supplier: sup._id, supplierName: sup.name, billNo: text(b.billNo, 40), lines, extra, total, note: text(b.note, 300), by: req.user._id });
  if (paid > 0) await pay(req, { ...b, amount: paid, note: 'Bill of ' + dm(day) }, 'supplier', { supplier: sup._id, purchase: p._id });
  return [BASE + '/material', 'Saved: ' + rs(total) + ' of material at ' + s.name + '.'];
});
save('/material/:id/cancel', async req => {
  const p = await Purchase.findById(req.params.id); need(p && !p.cancelled, 'This bill is already cancelled.');
  const mats = await materialFor(p.site); p.lines.forEach(l => { const x = mats.find(m => m.key === l.key); need(!x || x.left + 1e-9 >= l.qty, l.name + ' of this bill is already used or moved. Delete that entry first.'); });
  p.cancelled = true; await p.save(); await Money.deleteMany({ purchase: p._id }); return [BASE + '/material', 'Bill cancelled.'];
});
save('/suppliers', async (req, b) => {
  const f = { name: text(b.name, 80), phone: text(b.phone, 20), gstin: text(b.gstin, 20), note: text(b.note, 200) }; need(nameKey(f.name), 'Please write the supplier’s name.');
  const same = await Supplier.findOne({ key: nameKey(f.name) }).lean(); need(!same || S(same._id) === S(b.id), f.name + ' is already in the list.');
  if (isId(b.id)) { const s = await Supplier.findById(b.id); need(s, 'This supplier is not there any more.'); Object.assign(s, f); await s.save(); await Purchase.updateMany({ supplier: s._id }, { supplierName: s.name }); return [BASE + '/material', 'Changes saved.']; }
  await Supplier.create({ ...f, by: req.user._id }); return [BASE + '/material', 'Supplier saved.'];
});
save('/suppliers/:id/pay', async (req, b) => { const s = await Supplier.findById(req.params.id); need(s, 'This supplier is not there any more.'); await pay(req, b, 'supplier', { supplier: s._id }); return [BASE + '/material', 'Payment to ' + s.name + ' saved.']; });

// ====================== Money ======================
view('/money', async (req, res) => {
  const m = month(req.query.month), site = isId(req.query.site) ? req.query.site : '', from = moment(m.key + '-01', 'YYYY-MM-DD').subtract(5, 'month').format('YYYY-MM');
  const [cash, sites, all, list, months] = await Promise.all([cashInHand(), openSites(), Site.find({}).select('name').sort({ name: 1 }).lean(), Money.find({ day: m.match, ...(site ? { site } : {}) }).sort({ day: -1, createdAt: -1 }).populate('site supplier worker', 'name').populate('work', 'name what').populate('by', 'fullname username').lean(),
    Money.aggregate([{ $match: { day: { $gte: from + '-01', $lte: m.key + '-31' } } }, { $group: { _id: { m: { $substrCP: ['$day', 0, 7] }, d: '$dir' }, a: { $sum: '$amount' } } }])]);
  const six = Array.from({ length: 6 }, (x, i) => { const k = moment(from + '-01', 'YYYY-MM-DD').add(i, 'month'), key = k.format('YYYY-MM'), a = d => (months.find(r => r._id.m === key && r._id.d === d) || { a: 0 }).a; return { key, label: k.format('MMM YYYY'), in: r2(a('in')), out: r2(a('out')) }; });
  const kinds = {}; list.forEach(e => { kinds[e.kind] = r2((kinds[e.kind] || 0) + e.amount); });
  page(res, 'money', { tab: 'money', ...flash(req), m, cash, sites, all, filter: site, six, kinds, list: list.map(e => ({ ...e, id: S(e._id), who: (e.worker && e.worker.name) || (e.supplier && e.supplier.name) || (e.work && e.work.name) || '' })) });
});
save('/money', async (req, b) => {
  const kind = pick(b.kind, ['customer', 'expense', 'owner_in', 'owner_out', 'other_in'], ''), more = {}; need(kind, 'Please choose what it is.'); amountOf(b.amount);
  if (kind === 'customer') { more.site = (await siteOf(b.site))._id; more.no = await nextNo('receipt', Money, { no: { $gt: 0 } }); }
  if (kind === 'expense') { more.expenseType = pick(b.expenseType, EXPENSE_TYPES, 'Other'); if (isId(b.site)) more.site = (await siteOf(b.site))._id; }
  const e = await pay(req, b, kind, more); return [BASE + '/money', kind === 'customer' ? 'Payment saved. Receipt ' + e.no + ' is ready to print.' : 'Saved.'];
});
save('/money/:id/delete', async req => { await Money.deleteOne({ _id: req.params.id }); return [BASE + '/money', 'Entry deleted.']; });
view('/receipt/:id', async (req, res, next) => {
  const e = await Money.findOne({ _id: req.params.id, kind: 'customer' }).populate('site').lean(); if (!e || !e.site) return next();
  const before = await Money.aggregate([{ $match: { site: e.site._id, kind: 'customer' } }, { $group: { _id: null, a: { $sum: '$amount' } } }]);
  const words = require('number-to-words').toWords, inWords = n => { const cr = Math.floor(n / 1e7), la = Math.floor(n % 1e7 / 1e5), rest = Math.floor(n % 1e5); return [cr && words(cr) + ' crore', la && words(la) + ' lakh', (rest || !(cr || la)) && words(rest)].filter(Boolean).join(' ').replace(/,/g, ''); };
  page(res, 'receipt', { tab: 'money', ...flash(req), e: { ...e, id: S(e._id) }, site: e.site, words: inWords(Math.floor(e.amount)), paid: before[0] ? before[0].a : 0 });
});

// ====================== Rate list ======================
view('/rates', async (req, res) => page(res, 'rates', { tab: 'rates', ...flash(req), rates: await rateList() }));
view('/rates/paper', async (req, res) => page(res, 'ratepaper', { tab: 'rates', ...flash(req), rates: await rateList() }));
save('/rates', async (req, b) => {
  const now = await rateList(), rates = JSON.parse(JSON.stringify(now));
  rates.packages.forEach(p => { p.rates = p.rates.map((r, i) => { const n = num(b['p_' + p.key + '_' + i]); need(n > 0, p.name + ': a rate is missing.'); return n; }); });
  const names = arr(b.wName), units = arr(b.wUnit), lab = arr(b.wLabour), full = arr(b.wFull);
  rates.works = names.map((n, i) => ({ name: text(n, 120), unit: pick(units[i], C.WORK_UNITS, 'sq ft'), labour: num(lab[i]) || undefined, full: num(full[i]) || undefined })).filter(w => w.name);
  rates.works.forEach(w => need(w.labour || w.full, w.name + ': write a rate.'));
  const pc = arr(b.sPercent).map(num); need(pc.length === rates.stages.length && pc.every(x => x >= 0) && r2(pc.reduce((a, x) => a + x, 0)) === 100, 'The payment stages must add up to 100%.');
  rates.stages.forEach((s, i) => { s.percent = pc[i]; }); rates.draft = b.draft === '1';
  await Setting.findByIdAndUpdate('rates', { $set: { data: JSON.parse(JSON.stringify(rates)) } }, { upsert: true }); return [BASE + '/rates', 'Rate list saved. New estimates use it; old estimates keep their rates.'];
});

// The contractors list is shared with the rental business; here it opens in this look
require('./contractorRoutes').mount(router, BASE + '/contractors', only, (req, res, data) => page(res, 'contractors', { tab: 'contractors', ...data }));

module.exports = router;
module.exports.math = { estimateMath, siteSums };
