// What a money entry belongs to, so that its Detail can be opened: receipt, sale, purchase, worker, driver or our own vehicle.
// An entry without any of these (tea, loose cash …) gets nothing; the page then opens the entry itself.
const ttreceipt = require('./reciept');
const Sale = require('./Sale');
const buyitem = require('./buyitem');
const Labour = require('./Labour');
const S = v => String(v == null ? '' : v);
const RECEIPT_NO = /\bTT\/(?:\d{2}\/)?\d+/i;

// entries: plain money entries → Map(entry id → { href, name })
async function linksFor(entries) {
  const out = new Map(), rest = [], put = (m, href, name) => out.set(S(m._id), { href, name });
  for (const m of entries) {
    if (m.receipt) put(m, '/return/' + m.receipt, 'Open the receipt');
    else if (m.labour) put(m, '/detailemployee/' + m.labour, 'Open the worker');
    else if (m.driver || m.vehicle) put(m, '/drivers/' + (m.driver || m.vehicle), 'Open the driver');
    else rest.push(m);
  }
  if (!rest.length) return out;
  const ids = rest.map(m => m._id), numbers = [...new Set(rest.map(m => (S(m.comment).match(RECEIPT_NO) || [])[0]).filter(Boolean).map(n => n.toUpperCase()))];
  const [sales, buys, workers, receipts] = await Promise.all([
    Sale.find({ moneyreceipt: { $in: ids } }).select('moneyreceipt').lean(),
    buyitem.find({ moneyreceipt: { $in: ids } }).select('moneyreceipt').lean(),
    Labour.find({ advances: { $in: ids } }).select('advances').lean(),
    numbers.length ? ttreceipt.find({ receiptChallannumber: { $in: numbers } }).select('receiptChallannumber').lean() : []
  ]);
  const owner = new Map(), own = (docs, key, path, name) => docs.forEach(d => [].concat(d[key] || []).forEach(i => owner.set(S(i), { href: path + d._id, name })));
  own(workers, 'advances', '/detailemployee/', 'Open the worker'); own(buys, 'moneyreceipt', '/editbuy/', 'Open the purchase'); own(sales, 'moneyreceipt', '/saleedit/', 'Open the sale');
  const byNo = new Map(receipts.map(r => [r.receiptChallannumber, r]));
  for (const m of rest) {
    const o = owner.get(S(m._id)), r = byNo.get(((S(m.comment).match(RECEIPT_NO) || [])[0] || '').toUpperCase());
    if (o) out.set(S(m._id), o); else if (r) put(m, '/return/' + r._id, 'Open the receipt');
  }
  return out;
}

module.exports = { linksFor };
