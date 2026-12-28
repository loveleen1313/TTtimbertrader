// Joint bill: one paper for several open receipts of one person, and back to separate bills any time.
//   GET  /print3/:id          the joint bill, when the id is a joint bill (else the normal bill opens as always).
//                             The same address form, so WhatsApp PDF, phone PDF and shared links work without changes.
//   GET  /joint/:receiptId    choose which receipts to put together (goes to the joint bill if already linked)
//   GET  /joint/links.json    for the receipts list: which receipts are linked (shown there as one row), and who has more than one open
//   GET  /joint/find.json     one open receipt by its number (the same person with another phone number)
//   GET/POST /joint/:id/close one payment closes all open receipts of the joint bill, each with its own exact share
//   POST /joint               link them;  POST /joint/:id/unlink   back to separate bills
// Every receipt's part is cut out of its own normal bill, so the amounts are always the same as there.
const express = require('express');
const JointBill = require('./jointBillModel');
const Client = require('./client');
const ttreceipt = require('./reciept');
const { summarise, together, lastDayRent } = require('./receiptRent');
const receiptMoney = require('./receiptMoney');
const { typed } = require('./receiptNumber');
const people = require('./peopleSearch');
const moneyinandout = require('./moneyinandout');
const { returnAllGeneral } = require('./stockBack');
const { receiptLines } = require('./stockCalc');
const jointSplit = require('../public/javascripts/joint-split');
const payLines = require('./payLines');
const mongoose = require('mongoose');

const router = express.Router();
const S = v => String(v == null ? '' : v);
const isId = v => /^[a-f\d]{24}$/i.test(S(v));
const MAX = 60;
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);
const render = (res, view, data) => new Promise((ok, fail) => res.render(view, data, (e, html) => (e ? fail(e) : ok(html))));
const paise = n => Math.round(n * 100) / 100;

function loadBill(id) {
  return ttreceipt.findById(id).populate(['receiptclientname', 'receiptclientsitename', 'additionalcharges', 'moneyreceipt', 'generalinreceipt',
    { path: 'scaffoldingitemreceipt', populate: [{ path: 'onngoing', model: 'returnitem' }, { path: 'returnscaffolding', model: 'scaffoldingin' }] },
    { path: 'generalitemreceipt', populate: { path: 'onngoing', model: 'returnitem' } },
    { path: 'farmaitemreceipt', populate: { path: 'onngoing', model: 'farmain' } }]);
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function inWords(n) {
  n = Math.abs(Math.round(n));
  if (!n) return 'Zero';
  const two = k => (k < 20 ? ONES[k] : TENS[Math.floor(k / 10)] + (k % 10 ? ' ' + ONES[k % 10] : ''));
  const out = [];
  [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand'], [100, 'Hundred']].forEach(([v, w]) => { const q = Math.floor(n / v); if (q) { out.push((q > 99 ? inWords(q) : two(q)) + ' ' + w); n %= v; } });
  if (n) out.push((out.length ? 'And ' : '') + two(n));
  return out.join(' ');
}

const advanceOf = r => paise(receiptMoney.held(r.moneyreceipt));   // pending money is not counted
const totalOf = (html, no) => { const t = html.match(/<!--bill-final:(-?[\d.]+)-->/); if (!t) throw new Error('No total on the bill of ' + no); return Number(t[1]); };   // never go on with a part missing
const between = (html, a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); return i >= 0 && j > i ? html.slice(i, j) : ''; };

router.get('/print3/:id', wrap(async (req, res, next) => {
  const group = isId(req.params.id) && await JointBill.findById(req.params.id).lean();
  if (!group) return next();

  const found = (await Promise.all(group.receipts.map(loadBill))).map((r, i) => ({ r, no: r ? S(r.receiptChallannumber) : S(group.numbers[i]) }));
  const deleted = found.filter(x => !x.r).map(x => x.no);
  const here = found.filter(x => x.r).sort((a, b) => new Date(a.r.receiptdate) - new Date(b.r.receiptdate));
  if (!here.length) return res.status(404).send('The receipts of this joint bill were deleted.');
  // A closed receipt is settled: only the open ones are asked for. When all are closed, the whole bill is shown.
  const open = here.filter(x => x.r.final !== 1), shown = open.length ? open : here;
  const closed = open.length ? here.filter(x => x.r.final === 1).map(x => x.no) : [];

  let style = '', head = '';
  const parts = [];
  for (const { r, no } of shown) {
    const html = await render(res, 'print3', { receiptEdit: r });
    const table = between(html, '<!--bill-table-->', '<!--/bill-table-->').replace('<!--bill-table-->', '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/ id="[^"]*"/g, '');
    if (!table) throw new Error('No table on the bill of ' + no);
    style = style || between(html, '<style>', '</style>').replace('<style>', '');
    head = head || between(html, '<div class="header1">', '<div class="info">');
    const c = r.receiptclientname || {}, site = r.receiptclientsitename;
    parts.push({
      id: S(r._id), no, date: r.receiptdate, table, rent: totalOf(html, no), advance: advanceOf(r), pending: receiptMoney.pending(r),
      name: S(c.clientName).trim(), phone: S(c.phone).trim(), address: S(c.address).trim(),
      site: site ? [site.clientNamesite, site.addresssite].map(x => S(x).trim()).filter(Boolean).join(', ') : ''
    });
  }
  const phone = (parts.find(p => people.mobile(p.phone)) || parts[0]).phone;
  res.render('joint/bill', {
    group: { id: S(group._id) }, parts, style, head, phone, deleted, closed,
    anyOpen: open.length > 0,
    names: people.uniq(parts.map(p => p.name)), phones: people.uniq(parts.map(p => p.phone)), addresses: people.uniq(parts.map(p => p.address)),
    rent: parts.reduce((s, p) => s + p.rent, 0), advance: paise(parts.reduce((s, p) => s + p.advance, 0)), moneyPending: paise(parts.reduce((s, p) => s + p.pending, 0)), inWords
  });
}));

const OPEN = { final: { $ne: 1 } };
const full = filter => ttreceipt.find(filter).sort({ receiptdate: 1, _id: 1 }).limit(MAX).populate([...people.ITEMS, ...people.MONEY]).lean();
function line(r) {
  const c = r.receiptclientname || {}, m = summarise(r);
  return { id: S(r._id), no: S(r.receiptChallannumber), date: r.receiptdate, name: S(c.clientName).trim(), phone: S(c.phone).trim(), address: S(c.address).trim(),
    dropbox: r.dropbox === 'on', items: people.itemsOf(r, true).map(x => x.name + ' × ' + x.qty).join(', '), due: Math.round(m.due), advance: m.advance };
}
const linkOf = ids => JointBill.findOne({ receipts: { $in: ids } }).lean();

router.get('/joint/links.json', wrap(async (req, res) => {
  const [groups, open] = await Promise.all([
    JointBill.find().select('receipts numbers').lean(),
    ttreceipt.find(Object.assign({ dropbox: { $ne: 'on' } }, OPEN)).select('receiptclientname').populate({ path: 'receiptclientname', select: 'phone', options: { lean: true } }).lean()
  ]);
  const linked = {}, by = new Map();
  groups.forEach(g => g.receipts.forEach((r, i) => { linked[r] = { id: S(g._id), others: g.numbers.filter((n, k) => k !== i) }; }));
  open.forEach(r => { const c = r.receiptclientname; if (!c) return; const k = people.keyOf(c); by.set(k, (by.get(k) || []).concat(S(r._id))); });
  const several = {};
  by.forEach(list => { if (list.length > 1) list.forEach(id => { several[id] = list.length; }); });
  // The one row of each link in the list: all its open receipts together, with the same amounts as on their bills
  const cards = {}, inside = groups.length ? await ttreceipt.find(Object.assign({ _id: { $in: groups.flatMap(g => g.receipts) } }, OPEN)).sort({ receiptdate: 1, _id: 1 }).populate([...people.ITEMS, ...people.MONEY]).lean() : [];
  groups.forEach(g => {
    const mine = inside.filter(r => g.receipts.some(x => S(x) === S(r._id))); if (mine.length < 2) return;
    const m = together(mine.map(summarise)), pending = mine.reduce((t, r) => t + receiptMoney.pending(r), 0);
    cards[g._id] = { due: paise(m.due), rent: paise(m.rent), extra: paise(m.extra), advance: paise(m.advance), left: paise(m.remaining), days: m.runway, danger: m.danger, pending: paise(pending), receipts: mine.map(r => ({ id: S(r._id), no: S(r.receiptChallannumber), date: r.receiptdate, items: people.itemsOf(r, true).map(x => x.name + ' × ' + x.qty).join(', ').slice(0, 90) })) };
  });
  res.set('Cache-Control', 'no-store').json({ linked, several, groups: cards });
}));

router.get('/joint/find.json', wrap(async (req, res) => {
  const t = typed(S(req.query.no).trim().slice(0, 30));
  const list = t ? await full(Object.assign({ receiptChallannumber: { $in: t.list } }, OPEN)) : [];
  if (!list.length) return res.status(404).json({ error: 'No open receipt with this number.' });
  res.json(line(list[list.length - 1]));
}));

router.get('/joint/:receiptId', wrap(async (req, res, next) => {
  const id = req.params.receiptId;
  if (!isId(id)) return next();
  const group = await linkOf([id]);
  if (group && !req.query.change) return res.redirect('/print3/' + group._id);
  const me = await ttreceipt.findById(id).select('receiptclientname final').lean();
  if (!me) return res.status(404).send('Receipt not found');

  // Everything open of this person (same phone number), and what is on the joint bill already
  const client = await Client.findById(me.receiptclientname).select(people.FIELDS).lean();
  const recs = client ? (await people.wholePeople([client])).get(people.keyOf(client)) : [];
  const ids = [id, ...people.receiptIds(recs)];
  const rows = (await full({ $or: [Object.assign({ _id: { $in: ids } }, OPEN), { _id: { $in: group ? group.receipts : [] } }] })).map(line);
  const others = await JointBill.find({ receipts: { $in: rows.map(r => r.id) } }).lean();
  const on = new Set((group ? group.receipts : []).map(S));
  rows.forEach(r => {
    const other = others.find(g => S(g._id) !== S(group && group._id) && g.receipts.some(x => S(x) === r.id));
    r.other = other ? S(other._id) : '';
    r.tick = !r.other && (group ? on.has(r.id) : r.id === id || !r.dropbox);
  });
  res.render('joint/pick', { receiptId: id, closed: me.final === 1, group: group ? S(group._id) : '', rows, name: S(client && client.clientName).trim(), bad: S(req.query.bad) });
}));

router.post('/joint', wrap(async (req, res) => {
  const ids = [...new Set([].concat(req.body.receipts || []).filter(isId).map(x => x.toLowerCase()))].slice(0, MAX);
  const from = isId(req.body.from) ? req.body.from : ids[0];
  const back = bad => { res.locals.skipDaybook = true; res.redirect(from ? '/joint/' + from + '?change=1&bad=' + bad : '/ttreceiptall'); };
  if (ids.length < 2) return back('two');
  const list = await ttreceipt.find({ _id: { $in: ids } }).select('receiptChallannumber receiptdate receiptclientname final').populate({ path: 'receiptclientname', select: 'clientName' }).sort({ receiptdate: 1, _id: 1 }).lean();
  const old = isId(req.body.group) ? await JointBill.findById(req.body.group).lean() : null;
  const was = new Set((old ? old.receipts : []).map(S));
  if (list.length !== ids.length || list.some(r => r.final === 1 && !was.has(S(r._id)))) return back('gone');   // closed or deleted meanwhile
  const data = { receipts: list.map(r => r._id), numbers: list.map(r => S(r.receiptChallannumber)), name: S((list[0].receiptclientname || {}).clientName).trim(), by: req.user._id };
  let group;
  try { group = old ? await JointBill.findByIdAndUpdate(old._id, data, { new: true }) : await JointBill.create(data); }
  catch (e) { if (e.code === 11000) return back('other'); throw e; }
  res.locals.daybookCtx = data.name + ' · ' + data.numbers.join(', ');
  res.redirect('/print3/' + group._id);
}));

// ---------- Close all receipts of a joint bill with one payment ----------
// Every open receipt, oldest first, with the same amounts as on its bill
async function toClose(res, group) {
  const list = (await Promise.all(group.receipts.map(loadBill))).filter(r => r && r.final !== 1).sort((a, b) => new Date(a.receiptdate) - new Date(b.receiptdate));
  const rows = [];
  for (const r of list) {
    const no = S(r.receiptChallannumber), rent = totalOf(await render(res, 'print3', { receiptEdit: r }), no), advance = advanceOf(r);
    const general = new Set((r.generalitemreceipt || []).filter(Boolean).map(g => S(g.itemoutname).trim()));
    const out = receiptLines(r).filter(l => l.pending > 0).map(l => ({ name: l.name, qty: l.pending, general: general.has(l.name) }));
    rows.push({ r, id: S(r._id), no, date: r.receiptdate, rent, advance, pending: receiptMoney.pending(r), balance: paise(rent - advance), lastDay: lastDayRent(r), out });
  }
  return rows;
}
const stamp = rows => rows.map(x => x.id + ':' + x.balance).join('|');   // what the page showed; if a bill changed meanwhile, ask again
const CLOSE_BAD = { changed: 'Something on these receipts changed since you opened this page. The amounts below are the new ones. Please check and close again.', amount: 'Please write the amount as a number.', when: 'Please choose the date and time.' };

router.get('/joint/:id/close', wrap(async (req, res) => {
  const group = isId(req.params.id) && await JointBill.findById(req.params.id).lean();
  if (!group) return res.status(404).send('This joint bill was not found. It may have been made separate.');
  const rows = await toClose(res, group);
  res.render('joint/close', { id: S(group._id), name: group.name, numbers: group.numbers, stamp: stamp(rows), rows: rows.map(({ r, ...x }) => x), bad: CLOSE_BAD[req.query.bad] || '' });
}));

router.post('/joint/:id/close', wrap(async (req, res) => {
  const id = req.params.id, group = isId(id) && await JointBill.findById(id).lean();
  const again = bad => { res.locals.skipDaybook = true; res.redirect(group ? '/joint/' + id + '/close' + (bad ? '?bad=' + bad : '') : '/ttreceiptall'); };
  if (!group) return again();
  const rows = await toClose(res, group);
  if (!rows.length) return again();                                      // closed already (double click, second tab)
  if (S(req.body.stamp) !== stamp(rows)) return again('changed');
  // Payment lines; a page opened before they existed sends one amount
  const pay = payLines.read(req.body) || payLines.read({ payWay: req.body.way === 'out' ? '0' : '1', payAmount: S(req.body.amount), payMode: req.body.modeofpayment === 'paytm' ? 'paytm' : 'cash' });
  if (pay.bad) return again('amount');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(S(req.body.when)) || isNaN(new Date(req.body.when + 'Z'))) return again('when');
  const when = new Date(req.body.when + 'Z');   // India clock time, like all money entries
  const early = !!(req.body.mtTick && req.body.returnAll);   // came before 10 am: today is not counted
  const shares = jointSplit(rows.map(x => paise(x.balance - (early ? x.lastDay : 0))), pay.net), entries = payLines.perReceipt(pay.lines, shares);

  // All together or nothing: a receipt is never left half closed
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const claim = await ttreceipt.updateMany({ _id: { $in: rows.map(x => x.id) }, final: { $ne: 1 } }, { $set: { final: 1 } }, { session });
      if (claim.modifiedCount !== rows.length) throw Object.assign(new Error('closed meanwhile'), { again: true });
      for (const [i, x] of rows.entries()) {
        const c = x.r.receiptclientname || {};
        const ms = await moneyinandout.create(entries[i].map(e => ({ inandout: e.in ? 1 : 0, amount: e.amount, receipt: x.id, Dateandtimeinandout: when, modeofpayment: e.mode, transactionType: 'Rent',
          comment: 'recipt clear ' + x.no + ' ' + S(c.clientName).trim() + (rows.length > 1 ? ' (joint bill)' : '') })), { session, ordered: true });
        await ttreceipt.updateOne({ _id: x.id }, { $push: { moneyreceipt: { $each: ms.map(m => m._id) } } }, { session });
        if (req.body.returnAll) await returnAllGeneral(x.r._id, (x.r.generalitemreceipt || []).filter(Boolean).map(g => g._id), when, session, early);
      }
    });
  } catch (e) { if (e.again) return again('changed'); throw e; } finally { await session.endSession(); }

  const nos = rows.map(x => x.no).join(', ');
  res.locals.daybookCtx = S(group.name) + ' · ' + nos + ' · ' + payLines.words(pay.lines);
  res.redirect('/joint/' + id + '/close');
}));

router.post('/joint/:id/unlink', wrap(async (req, res) => {
  const group = isId(req.params.id) && await JointBill.findByIdAndDelete(req.params.id).lean();
  if (!group) { res.locals.skipDaybook = true; return res.redirect('/ttreceiptall'); }
  res.locals.daybookCtx = S(group.name) + ' · ' + group.numbers.join(', ');
  const left = await ttreceipt.find({ _id: { $in: group.receipts } }).select('receiptChallannumber').sort({ receiptdate: 1, _id: 1 }).lean();
  res.render('joint/separate', { rows: left.map(r => ({ id: S(r._id), no: S(r.receiptChallannumber) })), name: S(group.name) });
}));

// The money of all open receipts linked with this one, for its own page. null when it is not linked
router.totalOf = async group => {
  const list = await full(Object.assign({ _id: { $in: group.receipts } }, OPEN));
  return list.length > 1 ? together(list.map(summarise)) : null;
};

module.exports = router;
