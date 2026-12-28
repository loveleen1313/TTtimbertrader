// ======================================================================
//  Saved (finalised) bills.
//   POST /bills/save/:receiptId   save the bill page exactly as it is on screen (from gstprint)
//   GET  /bills                   list / search saved bills (?receipt=<id> for one receipt)
//   GET  /bills/:id               open a saved bill as it was saved, ready to print
//   GET  /print/:id           only the paper of a saved bill, for sharing (open without login, like the other bills)
//   POST /bills/:id/delete        delete a saved copy (only the person who saved it)
//  Mounted from routes/index.js (after the daybook recorder). Every page needs a login.
// ======================================================================
const express = require('express');
const crypto = require('crypto');
const moment = require('moment-timezone');
const SavedBill = require('./savedBillModel');
const ttreceipt = require('./reciept');
const Client = require('./client');

const router = express.Router();
const TZ = 'Asia/Kolkata';
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
const isId = v => /^[a-f\d]{24}$/i.test(String(v || ''));
const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const when = d => (d ? moment(d).tz(TZ).format('D MMM YYYY, h:mm a') : '');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_HTML = 6 * 1024 * 1024;   // a bill page is ~50–300 KB; this only stops mistakes

// Saved pages must never run code: drop scripts, event handlers and other active content.
// (The view page also sends a Content-Security-Policy that blocks scripts, as a second guard.)
function cleanHtml(html) {
  return String(html)
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/<(iframe|object|embed|frame|frameset|applet)\b[\s\S]*?(<\/\1\s*>|$)/gi, '')
    .replace(/<(base|meta)\b[^>]*(http-equiv|href)[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|action|formaction)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"')
    .replace(/\s+contenteditable(\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
}

// ---------- Save ----------
// The page sends its HTML as text/html (the app-wide JSON parser is limited to 100 KB)
router.post('/bills/save/:receiptId',
  require('body-parser').text({ type: 'text/html', limit: MAX_HTML }),   // Express 4.16 has no express.text
  async (req, res) => {
    if (!req.isAuthenticated()) { res.locals.skipDaybook = true; return res.status(401).json({ ok: false, error: 'Please log in again, then save.' }); }
    try {
      const { receiptId } = req.params;
      if (!isId(receiptId)) { res.locals.skipDaybook = true; return res.status(400).json({ ok: false, error: 'Unknown receipt.' }); }
      const html = typeof req.body === 'string' ? req.body : '';
      if (html.length < 200 || !/<table/i.test(html)) { res.locals.skipDaybook = true; return res.status(400).json({ ok: false, error: 'The bill page was empty.' }); }

      const receipt = await ttreceipt.findById(receiptId).select('receiptChallannumber receiptclientname').populate('receiptclientname', 'clientName').lean();
      if (!receipt) { res.locals.skipDaybook = true; return res.status(404).json({ ok: false, error: 'Receipt not found.' }); }

      // The bill number goes into the page's "Bill no" spot; check it is there before using up a number
      const SERIAL = /(<strong\b[^>]*\bid=["']serial-no["'][^>]*>)([\s\S]*?)(<\/strong>)/i;
      if (!SERIAL.test(html)) { res.locals.skipDaybook = true; return res.status(400).json({ ok: false, error: 'The bill number spot was not found on the page.' }); }

      const last = await SavedBill.findOne({ receipt: receiptId, kind: 'gst' }).sort({ version: -1 }).select('version billNo billSeq billMonth').lean();
      // A corrected version keeps its number; a receipt's first finalise takes the next number in the series
      const number = last && last.billSeq != null
        ? { billNo: last.billNo, billSeq: last.billSeq, billMonth: last.billMonth }
        : await SavedBill.takeNextBillNo(new Date());

      const total = Number(String(req.query.total || '').replace(/[^\d.\-]/g, ''));
      const bill = await SavedBill.create({
        receipt: receiptId,
        kind: 'gst',
        ...number,
        version: last ? last.version + 1 : 1,
        total: Number.isFinite(total) && String(req.query.total || '').trim() !== '' ? total : undefined,
        clientName: text(receipt.receiptclientname && receipt.receiptclientname.clientName, 200),
        html: cleanHtml(html).replace(SERIAL, (m, open, inner, close) => open + esc(number.billNo) + close),
        savedBy: req.user._id,
        savedByName: text(req.user.fullname || req.user.username, 120),
      });
      res.locals.daybookCtx = bill.billNo + ' v' + bill.version + (bill.clientName ? ' (' + bill.clientName + ')' : '') + (bill.total != null ? ' · ₹' + Math.round(bill.total).toLocaleString('en-IN') : '');
      res.json({ ok: true, id: String(bill._id), version: bill.version, billNo: bill.billNo, firstTime: bill.version === 1, url: '/bills/' + bill._id });
    } catch (e) {
      console.error('save bill', e);
      res.locals.skipDaybook = true;
      res.status(e.type === 'entity.too.large' ? 413 : 500).json({ ok: false, error: 'Could not save the bill. Please try again.' });
    }
  });

// ---------- List, month by month ----------
//  /bills                    this month's bills (by the day they were saved, India time)
//  /bills?month=2026-11      another month
//  /bills?q=…  /bills?receipt=<id>   search / one receipt, across all months
//  Month totals count only the latest version of each bill, so a bill saved twice is not counted twice.
const GST_RATE = 0.18;
const monthKey = d => moment(d).tz(TZ).format('YYYY-MM');
const monthLabel = key => moment.tz(key + '-01', TZ).format('MMMM YYYY');
const validMonth = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || ''));

async function billsFor(req) {
  const q = text(req.query.q, 60);
  const receipt = isId(req.query.receipt) ? String(req.query.receipt) : '';
  const filter = {};
  let month = '';
  if (receipt) filter.receipt = receipt;
  if (q) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ billNo: re }, { clientName: re }, { savedByName: re }];
  }
  if (!q && !receipt) {
    // A bill belongs to the month of its number (a correction saved later stays in that month)
    month = validMonth(req.query.month) ? req.query.month : monthKey(new Date());
    filter.billMonth = month;
  }
  const bills = await SavedBill.find(filter).sort({ billMonth: -1, billSeq: -1, version: -1 }).limit(2000)
    .select('receipt billNo billSeq billMonth version total clientName savedBy savedByName createdAt').lean();

  // Which copy is the latest for its receipt
  const latest = new Map();
  (await SavedBill.aggregate([
    { $match: { receipt: { $in: [...new Set(bills.map(b => b.receipt))] } } },
    { $group: { _id: '$receipt', v: { $max: '$version' } } },
  ])).forEach(x => latest.set(String(x._id), x.v));
  bills.forEach(b => {
    b.isLatest = latest.get(String(b.receipt)) === b.version;
    b.when = when(b.createdAt);
    b.day = moment(b.createdAt).tz(TZ).format('DD/MM/YYYY');
    b.mine = req.user && String(b.savedBy) === String(req.user._id);
  });
  return { bills, q, receipt, month };
}

// Mobile number for "Share": the customer of the receipt, or someone saved with the same name
const mobileOf = v => { const d = String(v == null ? '' : v).replace(/\D/g, '').slice(-10); return /^[6-9]\d{9}$/.test(d) && new Set(d).size > 2 ? d : ''; };
async function addPhones(bills) {
  const receipts = await ttreceipt.find({ _id: { $in: bills.map(b => b.receipt) } }).select('receiptclientname').lean();
  const clients = await Client.find({ $or: [{ _id: { $in: receipts.map(r => r.receiptclientname).filter(Boolean) } }, { clientName: { $in: [...new Set(bills.map(b => b.clientName).filter(Boolean))] } }] }).select('clientName phone').sort({ _id: 1 }).lean();
  const byId = new Map(), byName = new Map();
  clients.forEach(c => { const p = mobileOf(c.phone); if (p) { byId.set(String(c._id), p); byName.set(String(c.clientName).toLowerCase(), p); } });   // the newest one stays
  const own = new Map(receipts.map(r => [String(r._id), byId.get(String(r.receiptclientname))]));
  bills.forEach(b => { b.phone = own.get(String(b.receipt)) || byName.get(String(b.clientName || '').toLowerCase()) || ''; });
}

function totalsOf(bills) {
  const counted = bills.filter(b => b.isLatest);
  const total = counted.reduce((s, b) => s + (Number(b.total) || 0), 0);
  const taxable = total / (1 + GST_RATE);
  const r2 = n => Math.round(n * 100) / 100;
  return { count: counted.length, older: bills.length - counted.length, total: r2(total), taxable: r2(taxable), gst: r2(total - taxable), missingTotal: counted.filter(b => b.total == null).length };
}

router.get('/bills', isLoggedIn, async (req, res) => {
  const { bills, q, receipt, month } = await billsFor(req);
  const showOlder = req.query.older === '1' || !!receipt;
  await addPhones(bills);
  // Months that have bills, newest first, for the month picker
  const months = (await SavedBill.aggregate([
    { $match: { billMonth: { $exists: true } } },
    { $group: { _id: { receipt: '$receipt', m: '$billMonth' } } },      // count bills, not versions
    { $group: { _id: '$_id.m', n: { $sum: 1 } } },
    { $sort: { _id: -1 } },
  ])).map(m => ({ key: m._id, label: monthLabel(m._id), n: m.n }));
  if (month && !months.some(m => m.key === month)) months.unshift({ key: month, label: monthLabel(month), n: 0 });
  months.sort((a, b) => (a.key < b.key ? 1 : -1));

  const nav = month ? {
    label: monthLabel(month),
    prev: moment.tz(month + '-01', TZ).subtract(1, 'month').format('YYYY-MM'),
    next: moment.tz(month + '-01', TZ).add(1, 'month').format('YYYY-MM'),
    isCurrent: month === monthKey(new Date()),
  } : null;

  res.render('savedbills', {
    bills: showOlder ? bills : bills.filter(b => b.isLatest),
    totals: totalsOf(bills), q, receiptFilter: receipt, month, months, nav, showOlder,
    msg: text(req.query.msg, 20),
  });
});

// Month list as a spreadsheet (CSV) for the accountant: latest version of each bill only
router.get('/bills/export.csv', isLoggedIn, async (req, res) => {
  const { bills, month } = await billsFor(req);
  const rows = bills.filter(b => b.isLatest).sort((a, b) => (a.billMonth || '').localeCompare(b.billMonth || '') || (a.billSeq || 0) - (b.billSeq || 0));
  const cell = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const money = n => (n == null ? '' : (Math.round(n * 100) / 100).toFixed(2));
  const lines = [['Date', 'Bill no', 'Client', 'Taxable value', 'GST (18%)', 'Grand total', 'Version', 'Saved by'].join(',')];
  rows.forEach(b => {
    const t = Number(b.total);
    const has = b.total != null && Number.isFinite(t);
    const taxable = has ? t / (1 + GST_RATE) : null;
    lines.push([b.day, b.billNo, b.clientName, money(taxable), has ? money(t - taxable) : '', has ? money(t) : '', b.version, b.savedByName].map(cell).join(','));
  });
  const tot = totalsOf(rows);
  lines.push(['', 'TOTAL', rows.length + ' bills', money(tot.taxable), money(tot.gst), money(tot.total), '', ''].map(cell).join(','));
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="gst-bills-' + (month || 'search') + '.csv"');
  res.send('\uFEFF' + lines.join('\r\n'));   // BOM so Excel shows ₹ and names correctly
});

// ---------- View one, exactly as saved ----------
router.get('/bills/:id', isLoggedIn, async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).send('Bill not found');
  const bill = await SavedBill.findById(req.params.id).lean();
  if (!bill) return res.status(404).send('Bill not found');
  const newest = await SavedBill.findOne({ receipt: bill.receipt, kind: bill.kind }).sort({ version: -1 }).select('_id version').lean();
  const isLatest = !newest || String(newest._id) === String(bill._id);
  await addPhones([bill]);

  const nonce = crypto.randomBytes(16).toString('base64');
  res.set('Content-Security-Policy', [
    "default-src 'self'", "img-src 'self' data: https:", "style-src 'self' 'unsafe-inline' https:",
    "font-src 'self' data: https:", "script-src 'self' 'nonce-" + nonce + "'", "object-src 'none'",
    "base-uri 'none'", "form-action 'self'", "frame-ancestors 'self'",
  ].join('; '));
  res.set('Cache-Control', 'private, no-store');

  const bar = `
<div class="sb-bar" role="region" aria-label="Saved bill">
  <div class="sb-info">
    <b>Saved bill ${esc(bill.billNo)}</b> · version ${bill.version}${isLatest ? ' <span class="sb-tag ok">Latest</span>' : ' <span class="sb-tag old">Older version</span>'}
    <span class="sb-sub">Saved ${esc(when(bill.createdAt))}${bill.savedByName ? ' by ' + esc(bill.savedByName) : ''}</span>
  </div>
  <div class="sb-actions">
    <button type="button" id="sbPrint">Print</button>
    <button type="button" data-share="${bill._id}" data-no="${esc(bill.billNo)}" data-name="${esc(bill.clientName)}" data-phone="${bill.phone}">Share</button>
    ${isLatest ? '' : `<a href="/bills/${newest._id}">Open latest (v${newest.version})</a>`}
    <a href="/bills?receipt=${bill.receipt}">All versions</a>
    <a href="/gstprint/${bill.receipt}">Current bill</a>
    <a href="/bills">Saved bills</a>
  </div>
</div>
<style>
  .sb-bar { position: sticky; top: 0; z-index: 9999; display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; justify-content: space-between;
    margin: 0 0 16px; padding: 10px 16px; border-radius: 10px; background: #1f2a5a; color: #fff; font: 14px/1.4 Arial, sans-serif; }
  .sb-info b { font-size: 15px; } .sb-sub { display: block; opacity: .8; font-size: 12.5px; }
  .sb-tag { padding: 1px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 700; }
  .sb-tag.ok { background: #10b981; } .sb-tag.old { background: #f59e0b; color: #1f1300; }
  .sb-actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .sb-actions a, .sb-actions button { display: inline-flex; align-items: center; min-height: 36px; padding: 0 14px; border: 0; border-radius: 8px;
    background: #ffffff22; color: #fff; font: 600 13.5px Arial, sans-serif; text-decoration: none; cursor: pointer; }
  .sb-actions button { background: #10b981; }
  @media print { .sb-bar { display: none !important; } }
</style>
<script nonce="${nonce}">document.getElementById('sbPrint').addEventListener('click', function () { window.print(); });</script>
<script src="/javascripts/bill-share.js" defer></script>`;

  let html = bill.html;
  html = /<body[^>]*>/i.test(html) ? html.replace(/<body[^>]*>/i, m => m + bar) : bar + html;
  if (!/<title>/i.test(html)) html = html.replace(/<head[^>]*>/i, m => m + '<title>' + esc(bill.billNo) + ' (saved)</title>');
  res.type('html').send(html);
});

// ---------- Only the paper ----------
// Under /print/, because the WhatsApp helper on the computers knows only that address. Not a saved bill: a receipt or a quotation.
// The scripts of the saved page were taken out when it was saved; only our own files may run here.
router.get('/print/:id', async (req, res, next) => {
  try {
    const bill = isId(req.params.id) && await SavedBill.findById(req.params.id).select('billNo html').lean();
    if (!bill) return next();
    res.set('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'");
    res.set('Cache-Control', 'private, no-store');
    let html = bill.html;
    if (!/class="receipt"/.test(html)) html = html.replace(/<img class="bill"[^>]*>/, m => '<div class="receipt">' + m + '</div>');   // a bill added as a picture of its PDF
    html = html.replace(/<title>[\s\S]*?<\/title>/i, '').replace(/<head[^>]*>/i, m => m + '<title>GST Bill ' + esc(bill.billNo) + '</title>');
    const scripts = '<script src="/javascripts/saved-paper.js"></script><script src="/javascripts/bill-whatsapp.js"></script>';
    html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => scripts + '</body>') : html + scripts;
    res.type('html').send(html);
  } catch (e) { next(e); }
});

// ---------- Delete (only the person who saved it) ----------
router.post('/bills/:id/delete', isLoggedIn, async (req, res) => {
  const bill = isId(req.params.id) ? await SavedBill.findById(req.params.id).select('savedBy billNo version clientName receipt').lean() : null;
  if (!bill) { res.locals.skipDaybook = true; return res.redirect('/bills?msg=gone'); }
  if (String(bill.savedBy) !== String(req.user._id)) { res.locals.skipDaybook = true; return res.redirect('/bills?msg=notyours'); }
  await SavedBill.deleteOne({ _id: bill._id });
  res.locals.daybookCtx = bill.billNo + ' v' + bill.version + (bill.clientName ? ' (' + bill.clientName + ')' : '');
  res.redirect('/bills?msg=deleted' + (req.query.receipt && isId(req.query.receipt) ? '&receipt=' + req.query.receipt : ''));
});

module.exports = router;
