// Print at shop: a bill opened on a phone or any computer comes out of the shop's printer.
// The computer with the printer runs TT Print (public/shop-print). It asks /shopprint/next for work with its own key and
// the answer is held back until there is some, so a bill starts at once. Jobs are kept in memory only: a page that was not
// printed within a minute or so is dropped, it never comes out hours later when the printer is switched on.
//   /shopprint                    set-up page: connect the computer, choose the printer, test page
//   POST /shopprint/send          the button on a bill;  GET /shopprint/job/:id   how far it is
//   POST /shopprint/next, /done   only TT Print, with the key
const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');

// One record: the computer that prints. Only a fingerprint of its key is kept.
const ShopPrinter = mongoose.model('shopprinter', new mongoose.Schema({ one: { type: String, default: 'shop', unique: true }, key: String, pc: String, printer: String, printers: [String], by: String, at: Date }));

const router = express.Router();
const S = v => String(v == null ? '' : v);
const hash = k => crypto.createHash('sha256').update(k).digest('hex');
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : req.method === 'GET' && !/\.json$|\/job\//.test(req.path) ? res.redirect('/login') : res.status(401).json({ error: 'Please log in.' }));
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);
const HOLD = 25000, WAIT = 30000, PRINT = 110000;   // held request, waiting for the computer, printing

let seen = 0, waiting = null;            // when TT Print last asked, and its open request
const jobs = new Map();                  // id -> { id, line, state, bad, at }
const online = () => !!waiting || Date.now() - seen < 12000 || [...jobs.values()].some(j => state(j).state === 'printing');
const state = j => {
  if (j.state === 'waiting' && Date.now() - j.at > WAIT) Object.assign(j, { state: 'failed', bad: 'The shop computer did not answer. Is it on, with internet?' });
  if (j.state === 'printing' && Date.now() - j.at > PRINT) Object.assign(j, { state: 'failed', bad: 'No answer from the shop computer. Please look at the printer before you press again.' });
  return j;
};
const nextJob = () => [...jobs.values()].find(j => state(j).state === 'waiting');
function handOut() {                     // gives the first waiting job to the open request, once
  const j = waiting && nextJob(); if (!j) return;
  const w = waiting; waiting = null; clearTimeout(w.timer);
  Object.assign(j, { state: 'printing', at: Date.now() }); seen = Date.now();
  w.res.type('text').send(j.line + '\n' + w.printer);
}

router.get('/shopprint', isLoggedIn, wrap(async (req, res) => {
  const p = await ShopPrinter.findOne().lean();
  res.render('shopprint', { p: p && { pc: p.pc, printer: p.printer, printers: p.printers || [], by: p.by, at: p.at }, on: online() });
}));
router.get('/shopprint/status.json', isLoggedIn, wrap(async (req, res) => {
  const p = await ShopPrinter.findOne().select('pc printer printers').lean();
  res.set('Cache-Control', 'no-store').json({ ready: !!p, on: !!p && online(), pc: p ? p.pc : '', printer: p ? p.printer : '', printers: p ? p.printers : [] });
}));

router.post('/shopprint/pair', isLoggedIn, wrap(async (req, res) => {
  const key = crypto.randomBytes(32).toString('hex');
  await ShopPrinter.findOneAndUpdate({ one: 'shop' }, { $set: { key: hash(key), pc: '', printer: '', printers: [], by: req.user.username, at: new Date() } }, { upsert: true });
  seen = 0; if (waiting) { clearTimeout(waiting.timer); waiting.res.status(401).end(); waiting = null; }
  res.json({ link: 'ttprint:pair/' + (/^(localhost|127\.0\.0\.1)$/.test(req.hostname) ? 'local' : 'live') + '/' + key });
}));
router.post('/shopprint/printer', isLoggedIn, wrap(async (req, res) => {
  const p = await ShopPrinter.findOne().lean(), name = S(req.body.printer);
  if (!p || !(p.printers || []).includes(name)) { res.locals.skipDaybook = true; return res.redirect('/shopprint'); }
  await ShopPrinter.updateOne({ _id: p._id }, { $set: { printer: name } });
  if (waiting) waiting.printer = name;
  res.locals.daybookCtx = name;
  res.redirect('/shopprint');
}));

router.post('/shopprint/send', isLoggedIn, wrap(async (req, res) => {
  const b = req.body, page = S(b.page), id = S(b.id).toLowerCase(), no = S(b.no), look = S(b.look) || 'x';
  const stop = (code, error) => { res.locals.skipDaybook = true; res.status(code).json({ error }); };
  if (!/^(print|print3|printsale)$/.test(page) || !/^[0-9a-f]{24}$/.test(id) || !/^[A-Za-z0-9-]{1,20}$/.test(no) || !/^[a-z0-9]{1,16}$/.test(look)) return stop(400, 'This page cannot be printed at the shop.');
  if (!(await ShopPrinter.exists({}))) return stop(409, 'No computer is connected yet.');
  if (!online()) return stop(409, 'The shop computer is off or has no internet.');
  for (const [k, j] of jobs) if (Date.now() - j.at > 6e5) jobs.delete(k);
  if ([...jobs.values()].filter(j => state(j).state === 'waiting').length >= 20) return stop(429, 'Many pages are waiting. Please try again in a minute.');
  const job = new mongoose.Types.ObjectId().toString();
  jobs.set(job, { id: job, line: ['job', job, page, id, no, look].join(' '), state: 'waiting', bad: '', at: Date.now() });
  res.locals.daybookCtx = no;
  res.json({ job }); handOut();
}));
router.get('/shopprint/job/:id', isLoggedIn, (req, res) => {
  const j = jobs.get(S(req.params.id));
  res.set('Cache-Control', 'no-store').json(j ? { state: state(j).state, bad: j.bad } : { state: 'failed', bad: 'The website was updated just now. Please look at the printer, then press again.' });
});

// ---------- only TT Print, with its key ----------
const withKey = wrap(async (req, res, next) => {
  const k = S(req.get('X-TT-Print')), p = /^[0-9a-f]{64}$/.test(k) && await ShopPrinter.findOne({ key: hash(k) }).lean();
  if (!p) return res.status(401).end();
  req.shop = p; next();
});
router.post('/shopprint/next', withKey, wrap(async (req, res) => {
  const printers = S(req.body.printers).split('\n').map(x => x.trim().slice(0, 200)).filter(Boolean).slice(0, 30), pc = S(req.body.pc).slice(0, 60), p = req.shop;
  // the chosen printer, or the usual one of that computer
  const printer = printers.includes(p.printer) ? p.printer : printers.includes(S(req.body.first)) ? S(req.body.first) : printers[0] || '';
  if (p.pc !== pc || p.printer !== printer || (p.printers || []).join('\n') !== printers.join('\n')) await ShopPrinter.updateOne({ _id: p._id, key: p.key }, { $set: { pc, printer, printers } });
  if (req.socket.destroyed) return;
  if (waiting) { clearTimeout(waiting.timer); waiting.res.type('text').send('none'); }
  const me = waiting = { res, printer, timer: setTimeout(() => { if (waiting === me) { waiting = null; seen = Date.now(); res.type('text').send('none'); } }, HOLD) };
  res.on('close', () => { if (waiting === me) { clearTimeout(me.timer); waiting = null; } });   // computer switched off or internet gone
  seen = Date.now(); handOut();
}));
router.post('/shopprint/done', withKey, (req, res) => {
  const j = jobs.get(S(req.body.job)), bad = S(req.body.bad).slice(0, 200); seen = Date.now();
  if (j) Object.assign(j, { state: bad ? 'failed' : 'done', bad });
  res.type('text').send('ok');
});

module.exports = router;
