// ======================================================================
//  Contractors: painters, electricians, POP workers… who come to us and give their rates.
//  Note the number, rates and how good they are; later pick a work and compare the people.
//  One list for both businesses. mount() puts the same pages under another address with another look.
// ======================================================================
const express = require('express');
const bodyParser = require('body-parser');
const { Contractor, ContractorPhoto, WORKS, UNITS, STARS } = require('./contractorModel');
const nameCase = require('./nameCase');
const User = require('./users');

const S = v => String(v == null ? '' : v);
const text = (v, max) => S(v).replace(/\s+/g, ' ').trim().slice(0, max);
const isId = v => /^[a-f\d]{24}$/i.test(S(v));
const phoneOf = v => { const d = S(v).replace(/\D/g, ''); return /^(91|0)?[6-9]\d{9}$/.test(d) ? d.slice(-10) : d.slice(0, 13); };
const same = (a, b) => S(a).toLowerCase() === S(b).toLowerCase();
class Problem extends Error { constructor(msg, more) { super(msg); this.more = more; } }

// "painter" -> "Painter": one spelling for each work, ours or one typed before
async function worksOf(list) {
  const typed = (Array.isArray(list) ? list : [list]).map(w => text(w, 40)).filter(Boolean).slice(0, 12);
  const known = WORKS.concat(typed.length ? await Contractor.distinct('works') : []);
  const out = [];
  typed.forEach(w => { const k = known.find(x => same(x, w)) || nameCase(w); if (!out.some(x => same(x, k))) out.push(k); });
  return out;
}
const MAX_PHOTOS = 12;
const money = v => Number(S(v).replace(/[,₹\s]/g, ''));
function rateOf(b, works, req) {
  const n = money(b.rate);
  if (!S(b.rate).trim()) return null;
  if (!(n > 0) || n > 1e9) throw new Problem('Please write the rate as a number.');
  const to = S(b.rateTo).trim() ? money(b.rateTo) : 0;
  if (S(b.rateTo).trim() && (!(to >= n) || to > 1e9)) throw new Problem('The “up to” rate must be a number bigger than the first rate.');
  return { work: works.find(w => same(w, b.rateWork)) || works[0], kind: text(b.kind, 60), ...(to > n ? { to: Math.round(to * 100) / 100 } : {}), rate: Math.round(n * 100) / 100, unit: UNITS.includes(b.unit) ? b.unit : UNITS[0],
    material: ['labour', 'with'].includes(b.material) ? b.material : '', what: text(b.what, 160), by: req.user._id };
}
// Many rates typed at once, one on each line: "Gypsum 80-150", "PVC: ₹50 to 100", "Glass 250"
function ratesOf(b, works, req) {
  const lines = S(b.lines).split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!lines.length) throw new Problem('Please write the rates, one on each line.');
  if (lines.length > 60) throw new Problem('Please write not more than 60 rates at once.');
  return lines.map(l => {
    const m = /^(.*?\D)??[\s:=–-]*(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d+)?))?$/i.exec(l);
    const kind = m && S(m[1]).replace(/(?:₹|\brs\.?)\s*$/i, '').replace(/[\s:=–-]+$/, '').trim();
    if (!kind) throw new Problem('This line is not clear: “' + l.slice(0, 60) + '”. Write it like: Gypsum 80-150');
    return rateOf({ kind, rate: m[2], rateTo: m[3], rateWork: b.rateWork, unit: b.unit, material: b.material, what: b.what }, works, req);
  });
}
function reviewOf(b, req) {
  const stars = Number(b.stars);
  if (!STARS[stars]) return null;
  const used = b.used === true || b.used === 'true' || b.used === '1';
  return { stars, used, from: used ? '' : nameCase(text(b.from, 60)), text: text(b.review, 400), by: req.user._id };
}
async function details(b) {
  const f = { name: nameCase(text(b.name, 80)), phone: phoneOf(b.phone), phone2: phoneOf(b.phone2), works: await worksOf(b.works), area: text(b.area, 80), note: text(b.note, 600) };
  if (!f.name && !f.phone) throw new Problem('Please write the name or the phone number.');
  if (S(b.phone).trim() && f.phone.length < 7) throw new Problem('This phone number is not complete.');
  if (!f.works.length) throw new Problem('Please choose the work they do.');
  return f;
}
// Two people must not be saved with one number: show the first one instead
async function notTwice(f, id) {
  const nos = [f.phone, f.phone2].filter(p => p.length >= 7);
  const old = nos.length && await Contractor.findOne({ hidden: { $ne: true }, _id: { $ne: id || null }, $or: [{ phone: { $in: nos } }, { phone2: { $in: nos } }] }).select('name').lean();
  if (old) throw new Problem((old.name || 'Someone') + ' is already saved with this number.', { id: S(old._id) });
}
// One best person per work: the new one takes the mark from the old one
async function setBest(id, works) {
  if (!works.length) return '';
  const old = await Contractor.find({ _id: { $ne: id }, bestFor: { $in: works }, hidden: { $ne: true } }).select('name').lean();
  await Contractor.updateMany({ _id: { $ne: id }, bestFor: { $in: works } }, { $pull: { bestFor: { $in: works } } });
  await Contractor.updateOne({ _id: id }, { $addToSet: { bestFor: { $each: works } } });
  return old.map(o => o.name).filter(Boolean).join(', ');
}

async function viewer() {
  const names = new Map((await User.find({}).select('fullname username').lean()).map(u => [S(u._id), text(u.fullname || u.username, 40)]));
  const by = id => names.get(S(id)) || '', photos = new Map();
  (await ContractorPhoto.find({}).sort({ _id: -1 }).select('person').lean()).forEach(p => { const k = S(p.person); if (!photos.has(k)) photos.set(k, []); photos.get(k).push(S(p._id)); });
  return c => ({
    id: S(c._id), name: c.name || '', phone: c.phone || '', phone2: c.phone2 || '', works: c.works || [], bestFor: c.bestFor || [], area: c.area || '', note: c.note || '', added: c.createdAt, by: by(c.by), photos: photos.get(S(c._id)) || [],
    rates: (c.rates || []).map(r => ({ id: S(r._id), work: r.work, kind: r.kind || '', rate: r.rate, to: r.to || 0, unit: r.unit, material: r.material || '', what: r.what || '', at: r.at, by: by(r.by) })).reverse(),     // newest first
    reviews: (c.reviews || []).map(r => ({ id: S(r._id), stars: r.stars, used: !!r.used, from: r.from || '', text: r.text || '', at: r.at, by: by(r.by) })).reverse()
  });
}

function mount(router, base, guard, render) {
  router.get(base, guard, async (req, res, next) => {
    try {
      const [list, view] = await Promise.all([Contractor.find({ hidden: { $ne: true } }).sort({ _id: -1 }).lean(), viewer()]);
      const data = JSON.stringify({ base, works: WORKS, units: UNITS, stars: STARS, people: list.map(view) }).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ');
      await render(req, res, { data });
    } catch (e) { next(e); }
  });

  // Every change answers with the whole person again, so the page can redraw it
  const change = (path, work, ...before) => router.post(base + path, guard, ...before, async (req, res) => {
    try {
      if (req.params.id !== undefined && !isId(req.params.id)) throw new Problem('This person was not found.');
      const out = await work(req, res) || {};
      const id = req.params.id || out.id, c = await Contractor.findById(id).lean();
      if (!c) throw new Problem('This person was not found.');
      if (!res.locals.daybookCtx) res.locals.daybookCtx = [c.name, c.phone].filter(Boolean).join(' · ');
      res.json({ person: (await viewer())(c), before: out.before || '', gone: !!c.hidden });
    } catch (e) {
      if (!(e instanceof Problem)) console.error('contractors', path, e);
      res.locals.skipDaybook = true;
      res.status(e instanceof Problem ? 400 : 500).json(Object.assign({ error: e instanceof Problem ? e.message : 'It was not saved. Please try again.' }, e.more));
    }
  });
  const alive = async id => { const c = await Contractor.findOne({ _id: id, hidden: { $ne: true } }).lean(); if (!c) throw new Problem('This person was not found.'); return c; };

  change('', async (req, res) => {
    const b = req.body, f = await details(b), rate = rateOf(b, f.works, req), review = reviewOf(b, req);
    await notTwice(f);
    const c = await Contractor.create(Object.assign(f, { rates: rate ? [rate] : [], reviews: review ? [review] : [], by: req.user._id }));
    res.locals.daybookCtx = [f.name, f.phone, f.works.join(', '), rate && '₹' + rate.rate + ' per ' + rate.unit].filter(Boolean).join(' · ');
    return { id: c._id, before: b.best ? await setBest(c._id, [f.works.find(w => same(w, b.rateWork)) || f.works[0]]) : '' };
  });
  change('/:id', async req => {
    const c = await alive(req.params.id), f = await details(req.body);
    await notTwice(f, c._id);
    await Contractor.updateOne({ _id: c._id }, { $set: Object.assign(f, { bestFor: (c.bestFor || []).filter(w => f.works.includes(w)) }) });
  });
  change('/:id/rate', async (req, res) => {
    const c = await alive(req.params.id), r = rateOf(req.body, c.works, req);
    if (!r) throw new Problem('Please write the rate.');
    await Contractor.updateOne({ _id: c._id }, { $push: { rates: { $each: [r], $slice: -200 } } }, { runValidators: true });
    res.locals.daybookCtx = [c.name, r.work, r.kind].filter(Boolean).join(' · ') + ' ₹' + r.rate + (r.to ? ' to ' + r.to : '') + ' per ' + r.unit;
  });
  change('/:id/rates', async (req, res) => {
    const c = await alive(req.params.id), all = ratesOf(req.body, c.works, req);
    await Contractor.updateOne({ _id: c._id }, { $push: { rates: { $each: all.reverse(), $slice: -200 } } }, { runValidators: true });   // shown newest first: turned round, so they stand as typed
    res.locals.daybookCtx = c.name + ' · ' + all.length + ' rates';
  });
  // Photos: sent as a small JPEG
  const jpeg = bodyParser.raw({ type: 'image/jpeg', limit: '900kb' });
  router.get(base + '/:id/photo/:photo', guard, async (req, res, next) => {
    try {
      const p = isId(req.params.id) && isId(req.params.photo) && await ContractorPhoto.findOne({ _id: req.params.photo, person: req.params.id }).lean();
      if (!p) return res.status(404).end();
      res.set({ 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000' }).end(Buffer.from(p.jpg.buffer || p.jpg));
    } catch (e) { next(e); }
  });
  change('/:id/photo', async (req, res) => {
    const c = await alive(req.params.id), jpg = req.body;
    if (!Buffer.isBuffer(jpg) || jpg.length < 100 || jpg.readUIntBE(0, 3) !== 0xffd8ff) throw new Problem('This is not a photo.');
    if (await ContractorPhoto.countDocuments({ person: c._id }) >= MAX_PHOTOS) throw new Problem('There are already ' + MAX_PHOTOS + ' photos. Please delete an old one first.');
    await ContractorPhoto.create({ person: c._id, jpg, by: req.user._id });
    res.locals.daybookCtx = c.name;
  }, jpeg);
  change('/:id/photo/:line/delete', async req => {
    if (!isId(req.params.line)) throw new Problem('This photo was not found.');
    await ContractorPhoto.deleteOne({ _id: req.params.line, person: (await alive(req.params.id))._id });
  });
  change('/:id/review', async (req, res) => {
    const c = await alive(req.params.id), r = reviewOf(req.body, req);
    if (!r) throw new Problem('Please choose how good they are.');
    await Contractor.updateOne({ _id: c._id }, { $push: { reviews: { $each: [r], $slice: -200 } } }, { runValidators: true });
    res.locals.daybookCtx = c.name + ' · ' + STARS[r.stars];
  });
  for (const [path, list] of [['rate', 'rates'], ['review', 'reviews']]) {
    change('/:id/' + path + '/:line/delete', async req => {
      if (!isId(req.params.line)) throw new Problem('This line was not found.');
      await Contractor.updateOne({ _id: (await alive(req.params.id))._id }, { $pull: { [list]: { _id: req.params.line } } });
    });
  }
  change('/:id/best', async (req, res) => {
    const c = await alive(req.params.id), w = c.works.find(x => same(x, req.body.work));
    if (!w) throw new Problem('This work was not found.');
    res.locals.daybookCtx = c.name + ' · ' + w + (req.body.on ? '' : ' · mark removed');
    if (req.body.on) return { before: await setBest(c._id, [w]) };
    await Contractor.updateOne({ _id: c._id }, { $pull: { bestFor: w } });
  });
  change('/:id/delete', async req => { await Contractor.updateOne({ _id: (await alive(req.params.id))._id }, { $set: { hidden: true } }); });
  change('/:id/restore', async req => {
    const c = await Contractor.findById(req.params.id).lean();
    if (!c) throw new Problem('This person was not found.');
    await notTwice({ phone: c.phone || '', phone2: c.phone2 || '' }, c._id);
    const taken = await Contractor.distinct('bestFor', { _id: { $ne: c._id }, hidden: { $ne: true } });
    await Contractor.updateOne({ _id: c._id }, { $set: { hidden: false, bestFor: (c.bestFor || []).filter(w => !taken.includes(w)) } });
  });
}

const router = express.Router();
mount(router, '/contractors', (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login')), (req, res, data) => res.render('contractors/page', data));

module.exports = router;
module.exports.mount = mount;
