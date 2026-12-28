// =====================================================================
//  Daybook recorder
//  Writes one Daybook entry for every successful change made through the
//  routes listed below (who did it, what, which receipt/client, when).
//  Routes that already write their own Daybook entry are not listed here,
//  so nothing is recorded twice.
// =====================================================================

const Daybook = require('./daybook');
const ttreceipt = require('./reciept');
const moneyinandout = require('./moneyinandout');
const Labour = require('./Labour');
const productModel = require('./product');
const Client = require('./client');
const todo = require('./todo');
const transport = require('./transport');
const buyitem = require('./buyitem');
const Sale = require('./Sale');
const generalout = require('./generalout');
const farmaout = require('./farmaout');
const scaffoldingout = require('./scaffoldingout');
const scaffoldingin = require('./scaffoldingin');
const returnitem = require('./returnitem');
const farmain = require('./farmain');
const payLines = require('./payLines');

// ---------- small helpers ----------
const inr = n => '₹' + Math.round(Number(String(n == null ? '' : n).replace(/[,₹\s]/g, '')) || 0).toLocaleString('en-IN');   // '2,000' -> ₹2,000
const first = v => (Array.isArray(v) ? v[0] : v);
const list = v => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);
const filled = v => list(v).filter(x => String(x).trim() !== '');
const safe = fn => async (...a) => { try { return await fn(...a); } catch (e) { return ''; } };

// "TT/7023 (Gulshan Kumar)"
const receiptLabel = r => {
  if (!r) return '';
  const name = r.receiptclientname && r.receiptclientname.clientName;
  return (r.receiptChallannumber || 'receipt') + (name ? ' (' + name + ')' : '');
};
const receiptById = safe(async id => receiptLabel(await ttreceipt.findById(id).select('receiptChallannumber receiptclientname').populate('receiptclientname', 'clientName').lean()));
const receiptWith = (field) => safe(async id => receiptLabel(await ttreceipt.findOne({ [field]: id }).select('receiptChallannumber receiptclientname').populate('receiptclientname', 'clientName').lean()));
const nameOf = (Model, field) => safe(async id => { const d = await Model.findById(id).select(field).lean(); return d ? String(d[field] || '') : ''; });

const moneyInfo = safe(async id => {
  const m = await moneyinandout.findById(id).lean();
  if (!m) return '';
  const r = m.receipt ? await receiptById(m.receipt) : '';
  return inr(m.amount) + ' ' + (m.inandout == 1 ? 'in' : 'out') + (m.comment ? ' "' + m.comment + '"' : '') + (r ? ' · ' + r : '');
});

// "Count pipes (Loveleen → Ramesh)"
const personName = safe(async id => {
  if (!/^[a-f\d]{24}$/i.test(String(id || ''))) return '';
  const u = await require('./users').findById(id).select('fullname username').lean();
  return u ? (u.fullname || u.username) : '';
});
// The daybook is visible to everyone, so a private task (one person, or own task) is logged
// without its title or steps: only who gave it to whom. Everyone's tasks are logged in full.
const isTeamTask = t => !!t.forAll || (!t.assignedTo && !t.assignedBy);
const taskLabel = safe(async (id, withStatus) => {
  const t = await todo.findById(id).select('name work forAll assignedBy assignedTo').populate('assignedBy assignedTo', 'fullname username').lean();
  if (!t) return '';
  const who = p => (p && (p.fullname || p.username)) || '?';
  const status = withStatus ? ' · now ' + ({ 1: 'To do', 2: 'In progress', 3: 'Done', 4: 'Waiting' }[t.work] || '') : '';
  if (isTeamTask(t)) return (t.name || 'task') + ' (for everyone)' + status;
  return 'private task (' + who(t.assignedBy) + ' → ' + who(t.assignedTo) + ')' + status;
});
const stepLabel = safe(async (id, sid) => {
  const t = await todo.findById(id).select('name subtasks forAll assignedBy assignedTo').lean();
  if (!t) return '';
  if (!isTeamTask(t)) return await taskLabel(id);
  const s = (t.subtasks || []).find(x => String(x._id) === String(sid));
  return (t.name || 'task') + (s ? ': "' + s.text + '"' + (s.done ? ' ✓' : '') : '');
});
const newTaskLabel = async req => {
  if (req.body.assignedTo === 'all') return (req.body.title || '') + ' (for everyone)';
  const to = await personName(req.body.assignedTo);
  return 'private task' + (to ? ' → ' + to : ' (own)');
};

// ---------- what each route did ----------
// text: what happened   ctx(req): extra detail   before: look up ctx before the change (needed for deletes)
const A = {
  // Receipts
  'GET /deletereceipt/:id': { text: 'Receipt deleted', before: true, ctx: req => receiptById(req.params.id) },
  'POST /receipt/:id/toggle-pin': { text: 'Receipt pin changed', ctx: req => receiptById(req.params.id) },
  'POST /editdatereceipt/:id': { text: 'Receipt date changed', ctx: async req => (await receiptById(req.params.id)) + (req.body.receiptDate ? ' → ' + req.body.receiptDate : '') },
  'POST /Attachorderno/:id': { text: 'Attach order no. set', ctx: async req => (await receiptById(req.params.id)) + ' → ' + (req.body.Attachorderno || '') },
  'POST /receipt/:id/site': { text: 'Site person saved', ctx: async req => (await receiptById(req.params.id)) + ' · ' + [req.body.Namesite, req.body.Phonesite].filter(Boolean).join(', ') },
  'PUT /updateComment/:id': { text: 'Receipt comment changed', ctx: async req => (await receiptById(req.params.id)) + (req.body.comment ? ': "' + req.body.comment + '"' : '') },
  'POST /clearorder/:id': { text: 'Receipt cleared (account closed)', ctx: async req => { const pay = payLines.read(req.body); if (pay && !pay.bad) return (await receiptById(req.params.id)) + ' · ' + payLines.words(pay.lines); return (await receiptById(req.params.id)) + (req.body.Finalamount ? ' · final ' + inr(req.body.Finalamount) : '') + (req.body.modeofpayment ? ' · ' + req.body.modeofpayment : '') + (req.body.modeofpayment === 'cash' && req.body.cashGiven && Number(req.body.cashGiven) !== Number(req.body.Finalamount) ? ' ' + inr(req.body.cashGiven) + ', difference by Paytm' : ''); } },
  'GET /undoclear/:id': { text: 'Receipt clear undone (reopened)', ctx: req => receiptById(req.params.id) },
  'GET /addtosorted/:id': { text: 'Receipt moved to Sorted', ctx: req => receiptById(req.params.id) },
  'POST /savedropbox/:id': { text: 'Receipt moved to Dropbox', ctx: req => receiptById(req.params.id) },
  'POST /api/flag/:id': { text: 'Receipt flag changed', ctx: async req => (await receiptById(req.params.id)) + ' → ' + (req.body.flag === 'on' ? 'flagged' : 'unflagged') },
  'POST /saveflag/:id': { text: 'Receipt flag saved', ctx: async req => (await receiptById(req.params.id)) + (req.body.flagactual ? ': "' + req.body.flagactual + '"' : '') },
  'POST /toggleFlag/:id': { text: 'Receipt flag changed', ctx: req => receiptById(req.params.id) },
  'POST /toggleMaterialReceived/:id': { text: 'Material received changed', ctx: req => receiptById(req.params.id) },
  'POST /update-material-settlement/:id': { text: 'Receipt amount checked', ctx: req => receiptById(req.params.id) },
  'POST /transport/:id/toggle': { text: 'Transport status changed', ctx: async req => (await receiptById(req.params.id)) + ' → ' + (req.body.transportColor === 'red' ? 'pending' : req.body.transportColor === 'green' ? 'done' : 'off') },
  'POST /api/update-transportinfo/:id': { text: 'Transport chosen', ctx: async req => (await receiptById(req.params.id)) + ' → ' + (req.body.transportinfo || '') },
  'POST /saveetransport/:id': { text: 'Transport details saved', ctx: req => receiptById(req.params.id) },
  'POST /savePhoneCall/:id': { text: 'Phone call noted', ctx: async req => (await receiptById(req.params.id)) + (req.body.phonetalk ? ': "' + String(req.body.phonetalk).slice(0, 120) + '"' : '') },
  'DELETE /delete-phone-call/:id': { text: 'Phone call deleted', before: true, ctx: req => receiptWith('phone')(req.params.id) },

  // New receipts / items out
  'POST /savedata/:id': { text: 'Items added to receipt', ctx: async req => (await receiptById(req.params.id)) + ' · ' + filled(req.body['item[]']).join(', ') },
  'POST /savescaffolding/:id': { text: 'Scaffolding added to receipt', ctx: async req => (await receiptById(req.params.id)) + ' · ' + filled(req.body['length[]']).map((l, i) => l + "'×" + (list(req.body['height[]'])[i] || '') + "'").join(', ') },
  'POST /savefarma/:id': { text: 'Farma added to receipt', ctx: async req => (await receiptById(req.params.id)) + ' · ' + filled(req.body['quantityfarma[]']).length + ' line(s)' },

  // Edits of items out
  'POST /generalupdatee/:id': { text: 'Item edited', ctx: async req => (await receiptWith('generalitemreceipt')(req.params.id)) + ' · ' + (first(req.body['item[]']) || '') + ' qty ' + (first(req.body['quantity[]']) || '') + ' @ ' + (first(req.body['rent[]']) || '') },
  'POST /saveupdatefarma/:id': { text: 'Farma edited', ctx: async req => (await receiptWith('farmaitemreceipt')(req.params.id)) + ' · ' + [first(req.body['length1[]']), first(req.body['length2[]']), String(first(req.body['heightfarma[]']) || '').replace('Height ', '')].filter(Boolean).join(' × ') + ', ' + (first(req.body['quantityfarma[]']) || '') + ' set(s), ₹' + (first(req.body['ratefarma[]']) || 0) + ' a day' },
  'POST /updatescaffolding/:id': { text: 'Scaffolding edited', ctx: async req => (await receiptWith('scaffoldingitemreceipt')(req.params.id)) + ' · ' + (first(req.body['quantityscaffolding[]']) || '') + ' set(s), package ' + inr(first(req.body['ratemultipledayscaffolding[]'])) + ' for ' + (first(req.body['numberofdaysscaffolding[]']) || '?') + ' days, then ' + inr(first(req.body['Rentafterdaysscaffolding[]'])) + '/day' },

  // Deletes of items out
  'GET /deletegeneral/:id': { text: 'Item deleted from receipt', before: true, ctx: async req => (await receiptWith('generalitemreceipt')(req.params.id)) + ' · ' + (await nameOf(generalout, 'itemoutname')(req.params.id)) },
  'GET /deletefarma/:id': { text: 'Farma deleted from receipt', before: true, ctx: req => receiptWith('farmaitemreceipt')(req.params.id) },
  'GET /deletescaffolding/:id': { text: 'Scaffolding deleted from receipt', before: true, ctx: req => receiptWith('scaffoldingitemreceipt')(req.params.id) },

  // Returns
  'POST /savereturngeneralitem/:id': { text: 'Items returned', ctx: async req => (await receiptById(req.params.id)) + ' · ' + list(req.body['itemname[]']).map((n, i) => [n, list(req.body['quantity[]'])[i]]).filter(x => Number(x[1]) > 0).map(x => x[0] + ' ' + x[1]).join(', ') },
  'POST /savereturnfarmaitem/:id': { text: 'Farma returned', ctx: async req => (await receiptById(req.params.id)) + ' · ' + list(req.body['quantity[]']).filter(q => Number(q) > 0).reduce((s, q) => s + Number(q), 0) + ' set(s)' },
  'POST /saveScaffoldingReturn/:id': { text: 'Scaffolding returned', ctx: async req => (await receiptById(req.params.id)) + ' · ' + list(req.body['quantity[]']).filter(q => Number(q) > 0).reduce((s, q) => s + Number(q), 0) + ' set(s)' + (req.body.datetimeshow ? ' on ' + req.body.datetimeshow.replace('T', ' ') : '') },
  'POST /savereturnscaffoldingitem/:id': { text: 'Scaffolding pieces returned', ctx: req => receiptById(req.params.id) },
  'GET /deletegeneralitem/:id': { text: 'Item return deleted', before: true, ctx: safe(async req => { const r = await returnitem.findById(req.params.id).select('Itemname quantity receipt').lean(); return r ? (await receiptById(r.receipt)) + ' · ' + (r.Itemname || '') + ' ' + (r.quantity || '') : ''; }) },
  'GET /deletefarmaitem/:id': { text: 'Farma return deleted', before: true, ctx: safe(async req => { const r = await farmain.findById(req.params.id).select('noofsetsfarma receipt').lean(); return r ? (await receiptById(r.receipt)) + ' · ' + (r.noofsetsfarma || '') + ' set(s)' : ''; }) },
  'GET /scaffolding/delete/:id': { text: 'Scaffolding return deleted', before: true, ctx: safe(async req => { const r = await scaffoldingin.findById(req.params.id).select('parentOut quantityscaffolding').lean(); return r ? (await receiptWith('scaffoldingitemreceipt')(r.parentOut)) + ' · ' + (r.quantityscaffolding || '') + ' set(s)' : ''; }) },

  // Extra charges
  'POST /updateadditionalcharges/:id': { text: 'Extra charges added' },
  'POST /charge/:id': { text: 'Extra charge edited' },
  'POST /charge/:id/delete': { text: 'Extra charge deleted' },
  'POST /sitefare/:id/bill': { text: 'Driver did not get his fare at the site, put on the bill' },
  'POST /sitefare/:id/delete': { text: 'Fare at the site deleted' },
  'POST /charge/:id/driver': { text: 'Driver of a fare written' },
  'POST /drivers/:id/pay': { text: 'Driver payment' },
  'POST /drivers/:id/trip': { text: 'Added to driver\'s account' },
  'POST /drivers/:id/trip/:trip/delete': { text: 'Removed from driver\'s account' },
  'POST /drivers/:id/terms': { text: 'Driver\'s terms changed' },
  'POST /drivers/:id/expense': { text: 'Our vehicle expense' },

  // Money
  'POST /addtransactiondashboard': { text: 'Money entry added (dashboard)', ctx: async req => inr(req.body.amounttr) + ' ' + (req.body.itemCategory === '0' ? 'out' : 'in') + ' · ' + (req.body.transactionType || '') + ' · ' + (req.body.modeofpayment || 'cash') + (req.body.comment ? ' · "' + req.body.comment + '"' : '') },
  'POST /api/money/:id/undo': { text: 'Money entry undone', before: true, ctx: req => moneyInfo(req.params.id) },
  'POST /editmoney/:id': { text: 'Money entry edited', ctx: async req => (await moneyInfo(req.params.id)) },
  'GET /deletemoney/:id': { text: 'Money entry deleted', before: true, ctx: req => moneyInfo(req.params.id) },
  'GET /deletemoney/:productId/:receiptId': { text: 'Money entry deleted from receipt', before: true, ctx: req => moneyInfo(req.params.productId) },
  'POST /addtransactionlabour/:moneytransaction': { text: 'Labour payment added', ctx: async req => (await nameOf(Labour, 'name')(req.params.moneytransaction)) + ' · ' + ({ advance: 'Advance', salary: 'Salary', bonus: 'Bonus' }[req.body.kind] || 'Advance') + ' ' + inr(req.body.amount || req.body.amounttr) + ' ' + (req.body.mode || '') + (req.body.note ? ' · "' + req.body.note + '"' : '') },
  'POST /labour/pay/:payId/delete': { text: 'Labour payment deleted', before: true, ctx: req => moneyInfo(req.params.payId) },

  // Sales and purchases
  'POST /sale': { text: 'Sale bill created', ctx: async req => [req.body.Name, req.body.Phone].filter(Boolean).join(' · ') + ' · ' + filled(req.body['item[]']).length + ' item(s)' },
  'POST /client/:id/update': { text: 'Sale bill customer edited', ctx: async req => req.body.name || '' },
  'GET /deleteclient/:id': { text: 'Sale bill deleted', before: true, ctx: req => nameOf(Sale, 'name')(req.params.id) },
  'POST /buy': { text: 'Purchase saved', ctx: async req => (req.body.supplier || req.body.supplierName || '') + ' · ' + filled(req.body['item[]']).length + ' item(s)' },
  'POST /buy/:id/add-payment': { text: 'Purchase payment added', ctx: async req => (await nameOf(buyitem, 'supplier')(req.params.id)) + ' · ' + inr(req.body.paymentAmount) + ' ' + (req.body.paymentMode || '') },
  'POST /editbuy/:id': { text: 'Purchase edited', ctx: req => nameOf(buyitem, 'supplier')(req.params.id) },
  'GET /deletebuy/:id': { text: 'Purchase deleted', before: true, ctx: req => nameOf(buyitem, 'supplier')(req.params.id) },

  // Clients
  'POST /ttclient': { text: 'Client added', ctx: async req => [req.body.clientName, req.body.phone].filter(Boolean).join(' · ') },
  'POST /saveclient/:id': { text: 'Client edited', ctx: async req => req.body.clientName || (await nameOf(Client, 'clientName')(req.params.id)) },

  // Cash with people
  'POST /cash/handover': { text: 'Cash handed over', ctx: async req => (({ bank: 'Bank', home: 'Home' })[req.body.from] || (await personName(req.body.from)) || 'Someone') + ' → ' + (({ bank: 'Bank', home: 'Home' })[req.body.to] || (await personName(req.body.to)) || 'Someone') + ' · ' + inr(req.body.amount) + (req.body.note ? ' · "' + req.body.note + '"' : '') },
  'POST /cash/open': { text: 'Opening cash given' },
  'POST /cash/close': { text: 'Cash day closed' },
  'POST /cash/count': { text: 'Cash counted' },
  'POST /cash/move/:id/delete': { text: 'Cash handover deleted' },
  'POST /cash/count/:id/delete': { text: 'Cash count deleted' },
  'POST /cash/people': { text: 'Cash people list changed' },

  // Godown stock
  'POST /godowns': { text: 'Godowns added' },
  'POST /godowns/:id': { text: 'Godown changed', ctx: async req => (req.body.name || '') + (req.body.active === '0' ? ' · hidden' : '') },
  'POST /godowns/:id/delete': { text: 'Godown deleted' },
  'POST /stock/count': { text: 'Stock counted' },
  'POST /stock/move': { text: 'Stock entry' },
  'POST /stock/move/:id/delete': { text: 'Stock entry deleted' },
  'POST /stock/assign': { text: 'Godown set on receipts' },
  'POST /receipt/:id/godown': { text: 'Receipt godown changed', ctx: async req => (await receiptById(req.params.id)) + ' → ' + ((req.body.godown && (await nameOf(require('./stockModels').Godown, 'name')(req.body.godown))) || 'none') },

  // Labour / staff
  'POST /newlabour': { text: 'Worker added', ctx: async req => [req.body.name, req.body.role].filter(Boolean).join(' · ') },
  'POST /updatelabour/:id': { text: 'Worker edited', ctx: async req => (req.body.name || (await nameOf(Labour, 'name')(req.params.id))) + (req.body.active === '0' ? ' · marked as left' : '') },
  'POST /deleteemployee/:id': { text: 'Worker deleted', before: true, ctx: req => nameOf(Labour, 'name')(req.params.id) },
  'POST /labour/:id/day': { text: 'Attendance', ctx: async req => (await nameOf(Labour, 'name')(req.params.id)) + ' · ' + ({ P: 'Present', H: 'Half day', A: 'Absent', L: 'Paid leave', O: 'Off' }[req.body.status] || 'cleared') + ' · ' + req.body.day + (Number(req.body.overtime) > 0 ? ' · ' + Number(req.body.overtime) + 'h overtime' : '') + (req.body.site ? ' · ' + req.body.site : '') },
  'POST /labour/attendance/rest-present': { text: 'Attendance: rest marked present' },

  // Stock / products
  'POST /ttproduct': { text: 'Product added', ctx: async req => req.body.itemName || '' },
  'POST /edit/:id': { text: 'Product edited', ctx: async req => (req.body.itemName || (await nameOf(productModel, 'itemName')(req.params.id))) + (req.body.WorkingQuantity !== undefined ? ' · working qty ' + req.body.WorkingQuantity : '') },
  'GET /deleteitem/:id': { text: 'Product deleted', before: true, ctx: req => nameOf(productModel, 'itemName')(req.params.id) },

  // Money
  'POST /money/:id/received': { text: 'Pending money received', ctx: async req => (await receiptWith('moneyreceipt')(req.params.id)) + ' · ' + inr(((await moneyinandout.findById(req.params.id).select('amount').lean()) || {}).amount) + ' ' + (req.body.mode || '') },

  // Transport list
  'POST /savetransport': { text: 'Transport added', ctx: async req => [req.body.transportName, req.body.phoneNumber, req.body.plateNumber].filter(Boolean).join(' · ') },
  'POST /transport/:id/kind': { text: 'Transport type set', ctx: async req => (await nameOf(transport, 'name')(req.params.id)) + ' → ' + (req.body.kind || '') },
  'GET /deletetransportoffice/:id/': { text: 'Transport deleted', before: true, ctx: req => nameOf(transport, 'name')(req.params.id) },

  // To-do
  'POST /savetodo': { text: 'Task given', ctx: newTaskLabel },
  'POST /todo/quick': { text: 'Task given (quick add)' },
  'POST /updatetodo/:id': { text: 'Task updated', ctx: req => taskLabel(req.params.id) },
  'POST /movetodo/:id': { text: 'Task moved', ctx: req => taskLabel(req.params.id, true) },
  'POST /todo/:id/wait': { text: 'Task put on hold', ctx: req => taskLabel(req.params.id, true) },
  'POST /todo/:id/note': { text: 'Task note added', ctx: req => taskLabel(req.params.id) },
  'POST /deletetodoitem/:id': { text: 'Task deleted', before: true, ctx: req => taskLabel(req.params.id) },
  'POST /todo/:id/subtask': { text: 'Task step added', ctx: req => taskLabel(req.params.id) },
  'POST /todo/:id/subtask/:sid/toggle': { text: 'Task step ticked / unticked', ctx: req => stepLabel(req.params.id, req.params.sid) },
  'POST /todo/:id/subtask/:sid/delete': { text: 'Task step removed', before: true, ctx: req => stepLabel(req.params.id, req.params.sid) },

  // Older purchase form (buyitemtt) that is still reachable
  'POST /receiptfinal': { text: 'Items saved (final form)', ctx: async req => filled(req.body['item[]']).join(', ') },

  // Saved (finalised) bills; the route fills in the bill no., version and total
  'POST /bills/save/:receiptId': { text: 'GST bill finalised & saved' },
  'POST /bills/:id/delete': { text: 'Saved bill deleted' },

  // Missed enquiries; the route fills in who, what and why
  'POST /enquiries': { text: 'Missed enquiry noted' },
  'POST /enquiries/:id': { text: 'Missed enquiry edited' },
  'POST /enquiries/:id/status': { text: 'Missed enquiry status changed' },
  'POST /enquiries/:id/delete': { text: 'Missed enquiry deleted' },

  // Contractors; the routes fill in who and what
  'POST /contractors': { text: 'Contractor added' },
  'POST /contractors/:id': { text: 'Contractor edited' },
  'POST /contractors/:id/rate': { text: 'Contractor rate added' },
  'POST /contractors/:id/rate/:line/delete': { text: 'Contractor rate deleted' },
  'POST /contractors/:id/rates': { text: 'Contractor rates added' },
  'POST /contractors/:id/photo': { text: 'Contractor photo added' },
  'POST /contractors/:id/photo/:line/delete': { text: 'Contractor photo deleted' },
  'POST /contractors/:id/review': { text: 'Contractor review added' },
  'POST /contractors/:id/review/:line/delete': { text: 'Contractor review deleted' },
  'POST /contractors/:id/best': { text: 'Best contractor marked' },
  'POST /contractors/:id/delete': { text: 'Contractor deleted' },
  'POST /contractors/:id/restore': { text: 'Contractor brought back' },

  // Quotations; the routes fill in number and customer
  'POST /quotations': { text: 'Quotation made' },
  'POST /quotations/:id': { text: 'Quotation changed' },
  'POST /quotations/:id/status': { text: 'Quotation answer' },
  'POST /quotations/:id/delete': { text: 'Quotation deleted' },
  'POST /quotations/:id/restore': { text: 'Quotation brought back' },

  // Joint bill; the routes fill in the detail
  'POST /shopprint/send': { text: 'Printed at shop' },
  'POST /shopprint/pair': { text: 'Shop printer: new computer connected' },
  'POST /shopprint/printer': { text: 'Shop printer chosen' },
  'POST /joint': { text: 'Receipts put on one bill' },
  'POST /joint/:id/close': { text: 'Joint bill closed (all its receipts)' },
  'POST /calls': { text: 'Customer called' },
  'POST /joint/:id/unlink': { text: 'Joint bill made separate again' },

  // To buy list and item names; the routes fill in the detail
  'POST /tobuy': { text: 'Added to buy list' },
  'POST /tobuy/:id': { text: 'Buy list line edited' },
  'POST /tobuy/:id/done': { text: 'Buy list' },
  'POST /tobuy/:id/delete': { text: 'Removed from buy list' },
  'POST /itemnames': { text: 'Item name linked' },
  'POST /itemnames/:id/delete': { text: 'Item name unlinked' },

  // Our own costs on a receipt (not billed); the routes fill in the detail
  'POST /receipt/:id/costs': { text: 'Our cost added' },
  'POST /receiptcost/:id/pay': { text: 'Our cost paid' },
  'POST /receiptcost/:id/delete': { text: 'Our cost deleted' },

  // Accounts
  'POST /register': { text: 'New user registered', ctx: async req => req.body.username || '' },
  'POST /upload': { text: 'File uploaded', ctx: async req => req.body.filecaption || '' }
};

// Match "/deletemoney/abc/def" to "/deletemoney/:productId/:receiptId" etc.
const compiled = Object.keys(A).map(key => {
  const [method, path] = key.split(' ');
  const names = [];
  const pattern = '^' + path.replace(/\/$/, '').split('/').map(seg => seg.startsWith(':') ? (names.push(seg.slice(1)), '([^/]+)') : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('/') + '/?$';
  return { key, method, names, re: new RegExp(pattern, 'i') };
});

function match(req) {
  const path = req.path;
  for (const c of compiled) {
    if (c.method !== req.method) continue;
    const m = path.match(c.re);
    if (m) {
      const params = {};
      c.names.forEach((n, i) => { params[n] = decodeURIComponent(m[i + 1]); });
      return { action: A[c.key], params };
    }
  }
  return null;
}

module.exports = async function daybookLogger(req, res, next) {
  const hit = match(req);
  if (!hit) return next();

  const { action, params } = hit;
  const view = { params, get body() { return req.body || {}; } };   // read the form when needed (file uploads fill it later)
  let ctxPromise = null;
  const runCtx = () => (action.ctx ? Promise.resolve(action.ctx(view)).catch(() => '') : Promise.resolve(''));

  // For deletes, read what is being deleted before it is gone
  if (action.before) {
    try { ctxPromise = Promise.resolve(await runCtx()); } catch (e) { ctxPromise = Promise.resolve(''); }
  }

  res.on('finish', async () => {
    try {
      if (res.statusCode >= 400) return;                       // only successful changes
      if (res.locals && res.locals.skipDaybook) return;        // the route refused the change
      if (!req.user || /^\/login(\?|$)/.test(res.get('Location') || '')) return;   // not logged in: sent to the login page, nothing changed
      if (/[?&]txn=(invalid|error)/.test(res.get('Location') || '')) return;
      // A route can say what to log itself (res.locals.daybookCtx), e.g. when only it knows the result
      const own = res.locals && res.locals.daybookCtx;
      const ctx = String((own != null ? own : await (ctxPromise || runCtx())) || '').replace(/\s+/g, ' ').replace(/^ · | · $/g, '').trim();
      await Daybook.create({
        daybookinandout: action.text + (ctx ? ': ' + ctx : ''),
        Dateandtimedaybook: new Date(),   // real time, same as the existing login / access entries
        maker: (req.user && req.user.username) || 'unknown'
      });
    } catch (e) {
      console.error('Daybook log failed for', req.method, req.path, e.message);
    }
  });

  next();
};

module.exports.actions = A;
