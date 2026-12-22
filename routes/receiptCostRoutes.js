// ======================================================================
//  Our costs on a receipt (/receipt/:id/costs) and all of them (/ourcosts).
//  Money we spend on a job that the customer does not pay: a subcontractor who fits the
//  scaffolding, transport we bear, our labour… Kept off the bill. Paying one makes a money-out
//  entry (not linked to the receipt, so the receipt's security stays as it is).
// ======================================================================
const express = require('express');
const moment = require('moment-timezone');
const { ReceiptCost, KINDS } = require('./receiptCostModel');
const ttreceipt = require('./reciept');
const moneyinandout = require('./moneyinandout');
const userModel = require('./users');
require('./client');   // receipts are shown with their client's name

const router = express.Router();
const TZ = 'Asia/Kolkata';
const isLoggedIn = (req, res, next) => (req.isAuthenticated() ? next() : res.redirect('/login'));
const isId = v => /^[a-f\d]{24}$/i.test(String(v || ''));
const S = v => String(v == null ? '' : v);
const text = (v, max) => S(v).replace(/\s+/g, ' ').trim().slice(0, max);
const amountOf = v => { const n = Number(S(v).replace(/[,₹\s]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
const kindOf = Object.fromEntries(KINDS.map(k => [k.key, k]));
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
// Money dates are India wall-clock time stored as if UTC (same as every money entry)
const moneyNow = () => new Date(moment.tz(TZ).format('YYYY-MM-DDTHH:mm:ss') + 'Z');
const dayOfInput = s => (/^\d{4}-\d{2}-\d{2}$/.test(S(s)) ? new Date(s + 'T00:00:00Z') : null);

function refuse(req, res, msg) {
  res.locals.skipDaybook = true;
  const back = /^\/(receipt\/[a-f\d]{24}\/costs|ourcosts)$/i.test(S(req.body.back)) ? req.body.back : (/^\/receipt\//.test(req.path) && isId(req.params.id) ? '/receipt/' + req.params.id + '/costs' : '/ourcosts');
  res.redirect(back + '?msg=' + encodeURIComponent(msg));
}
const backTo = (req, fallback) => (/^\/(receipt\/[a-f\d]{24}\/costs|ourcosts)$/i.test(S(req.body.back)) ? req.body.back : fallback);

function loadReceipt(id) {
  return ttreceipt.findById(id)
    .populate('receiptclientname', 'clientName phone')
    .populate('additionalcharges')
    .populate({ path: 'scaffoldingitemreceipt', populate: { path: 'returnscaffolding', model: 'scaffoldingin' } })
    .populate({ path: 'generalitemreceipt', populate: { path: 'onngoing', model: 'returnitem' } })
    .populate({ path: 'farmaitemreceipt', populate: { path: 'onngoing', model: 'farmain' } });
}
const label = r => (r ? (r.receiptChallannumber || 'receipt') + (r.receiptclientname && r.receiptclientname.clientName ? ' (' + r.receiptclientname.clientName + ')' : '') : '');

// Money-out entry for a paid cost
async function payOut(cost, receipt, mode, user) {
  const k = kindOf[cost.kind] || kindOf.other;
  const m = await moneyinandout.create({
    inandout: 0,
    amount: cost.amount,
    Dateandtimeinandout: moneyNow(),
    modeofpayment: mode,
    transactionType: k.money,
    comment: 'Our cost ' + (receipt ? receipt.receiptChallannumber : '') + ' · ' + k.label.replace(/ \(.*\)$/, '') + (cost.paidTo ? ' · ' + cost.paidTo : '') + (cost.note ? ' · ' + cost.note : ''),
    by: user._id
  });
  return m._id;
}

// Totals of our costs per receipt, for other pages (receipt page, clear page)
async function costsFor(receiptId) {
  const list = await ReceiptCost.find({ receipt: receiptId }).sort({ day: 1, createdAt: 1 }).lean();
  return { list, total: list.reduce((s, c) => s + (Number(c.amount) || 0), 0), due: list.filter(c => c.status === 'due').reduce((s, c) => s + (Number(c.amount) || 0), 0) };
}

// ---------- One receipt ----------
router.get('/receipt/:id/costs', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).send('Receipt not found');
    const [receipt, costs, users] = await Promise.all([loadReceipt(req.params.id), costsFor(req.params.id), userModel.find({}).select('fullname username').lean()]);
    if (!receipt) return res.status(404).send('Receipt not found');
    const rent = require('./receiptRent').summarise(receipt);
    const who = new Map(users.map(u => [S(u._id), S(u.fullname || u.username).trim() || 'Someone']));
    const names = await ReceiptCost.distinct('paidTo');
    res.render('receiptcosts', {
      receipt, label: label(receipt), rent, costs, KINDS, kindOf,
      rows: costs.list.map(c => ({ ...c, id: S(c._id), byName: who.get(S(c.by)) || '', mine: S(c.by) === S(req.user._id),
        dayText: c.day ? moment.utc(c.day).format('D MMM YYYY') : moment(c.createdAt).tz(TZ).format('D MMM YYYY') })),
      paidToNames: names.filter(Boolean).sort(),
      todayStr: moment.tz(TZ).format('YYYY-MM-DD'),
      message: text(req.query.msg, 160), saved: req.query.saved === '1'
    });
  } catch (e) {
    console.error('receipt costs page', e);
    res.status(500).send('Could not open our costs');
  }
});

router.post('/receipt/:id/costs', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, 'Receipt not found.');
    const receipt = await ttreceipt.findById(req.params.id).select('receiptChallannumber receiptclientname').populate('receiptclientname', 'clientName').lean();
    if (!receipt) return refuse(req, res, 'Receipt not found.');
    const amount = amountOf(req.body.amount);
    if (!amount) return refuse(req, res, 'Please write the amount.');
    const kind = kindOf[req.body.kind] ? req.body.kind : 'other';
    const status = ['paid', 'due', 'outside'].includes(req.body.status) ? req.body.status : 'paid';
    const mode = req.body.mode === 'paytm' ? 'paytm' : 'cash';
    const cost = new ReceiptCost({
      receipt: receipt._id, kind, amount, status,
      paidTo: text(req.body.paidTo, 80), note: text(req.body.note, 300),
      day: dayOfInput(req.body.day) || dayOfInput(moment.tz(TZ).format('YYYY-MM-DD')),
      mode: status === 'paid' ? mode : '', by: req.user._id
    });
    if (status === 'paid') { cost.money = await payOut(cost, receipt, mode, req.user); cost.paidAt = new Date(); }
    await cost.save();
    res.locals.daybookCtx = label(receipt) + ' · ' + kindOf[kind].label + (cost.paidTo ? ' · ' + cost.paidTo : '') + ' · ' + inr(amount) + ' · ' + (status === 'paid' ? 'paid ' + mode : status === 'due' ? 'to pay later' : 'already in money entries');
    res.redirect(backTo(req, '/receipt/' + receipt._id + '/costs') + '?saved=1');
  } catch (e) {
    console.error('receipt cost add', e);
    refuse(req, res, 'Could not save. Please try again.');
  }
});

// ---------- Pay a cost that was due ----------
router.post('/receiptcost/:id/pay', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, 'Not found.');
    const mode = req.body.mode === 'paytm' ? 'paytm' : 'cash';
    // claim it first, so a double click pays once
    const cost = await ReceiptCost.findOneAndUpdate({ _id: req.params.id, status: 'due' }, { $set: { status: 'paid', mode, paidAt: new Date() } }, { new: true });
    if (!cost) return refuse(req, res, 'Already paid.');
    const receipt = await ttreceipt.findById(cost.receipt).select('receiptChallannumber receiptclientname').populate('receiptclientname', 'clientName').lean();
    try {
      cost.money = await payOut(cost, receipt, mode, req.user);
      await cost.save();
    } catch (e) {
      await ReceiptCost.updateOne({ _id: cost._id }, { $set: { status: 'due' }, $unset: { mode: 1, paidAt: 1 } });
      throw e;
    }
    res.locals.daybookCtx = label(receipt) + (cost.paidTo ? ' · ' + cost.paidTo : '') + ' · ' + inr(cost.amount) + ' ' + mode;
    res.redirect(backTo(req, '/receipt/' + cost.receipt + '/costs'));
  } catch (e) {
    console.error('receipt cost pay', e);
    refuse(req, res, 'Could not save. Please try again.');
  }
});

// ---------- Delete (only by the person who entered it; its money-out entry goes too) ----------
router.post('/receiptcost/:id/delete', isLoggedIn, async (req, res) => {
  try {
    if (!isId(req.params.id)) return refuse(req, res, 'Not found.');
    const cost = await ReceiptCost.findById(req.params.id).lean();
    if (!cost) return refuse(req, res, 'Not found.');
    if (S(cost.by) !== S(req.user._id)) return refuse(req, res, 'Only the person who entered it can delete it.');
    if (cost.money) await moneyinandout.deleteOne({ _id: cost.money });
    await ReceiptCost.deleteOne({ _id: cost._id });
    const receipt = await ttreceipt.findById(cost.receipt).select('receiptChallannumber receiptclientname').populate('receiptclientname', 'clientName').lean();
    res.locals.daybookCtx = label(receipt) + (cost.paidTo ? ' · ' + cost.paidTo : '') + ' · ' + inr(cost.amount) + (cost.money ? ' (its money-out entry removed too)' : '');
    res.redirect(backTo(req, '/receipt/' + cost.receipt + '/costs'));
  } catch (e) {
    console.error('receipt cost delete', e);
    refuse(req, res, 'Could not delete. Please try again.');
  }
});

// ---------- All receipts: what is still to pay, and costs by month ----------
router.get('/ourcosts', isLoggedIn, async (req, res) => {
  try {
    const month = /^\d{4}-\d{2}$/.test(S(req.query.month)) ? req.query.month : moment.tz(TZ).format('YYYY-MM');
    const a = new Date(month + '-01T00:00:00Z'), b = new Date(moment.utc(a).add(1, 'month').toISOString());
    const [due, inMonth] = await Promise.all([
      ReceiptCost.find({ status: 'due' }).sort({ day: 1 }).populate({ path: 'receipt', select: 'receiptChallannumber receiptclientname', populate: { path: 'receiptclientname', select: 'clientName' } }).lean(),
      ReceiptCost.find({ day: { $gte: a, $lt: b } }).sort({ day: -1 }).populate({ path: 'receipt', select: 'receiptChallannumber receiptclientname', populate: { path: 'receiptclientname', select: 'clientName' } }).lean()
    ]);
    const sum = l => l.reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const byPerson = new Map();
    due.forEach(c => { const k = c.paidTo || 'Not named'; byPerson.set(k, (byPerson.get(k) || 0) + (Number(c.amount) || 0)); });
    const byKind = KINDS.map(k => ({ ...k, amount: sum(inMonth.filter(c => c.kind === k.key)) })).filter(k => k.amount);
    const view = c => ({ ...c, id: S(c._id), receiptId: c.receipt ? S(c.receipt._id) : '', label: label(c.receipt), dayText: c.day ? moment.utc(c.day).format('D MMM') : '' });
    res.render('ourcosts', {
      month, monthText: moment.utc(a).format('MMMM YYYY'),
      prev: moment.utc(a).subtract(1, 'month').format('YYYY-MM'), next: moment.utc(a).add(1, 'month').format('YYYY-MM'),
      isThisMonth: month === moment.tz(TZ).format('YYYY-MM'),
      due: due.map(view), dueTotal: sum(due), byPerson: [...byPerson].sort((x, y) => y[1] - x[1]),
      rows: inMonth.map(view), monthTotal: sum(inMonth), byKind, kindOf,
      message: text(req.query.msg, 160)
    });
  } catch (e) {
    console.error('our costs page', e);
    res.status(500).send('Could not open our costs');
  }
});

module.exports = router;
module.exports.costsFor = costsFor;
