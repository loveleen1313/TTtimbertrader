// "Material received" and the final balance of a receipt.
// Received: by itself, when every set and every part is written as returned.
// The amount (advance minus bill, receiptRent) is not shown until somebody opened it and pressed "Amount is OK".
// If the bill changes after that, it has to be checked again.
// Needs the receipt with its items, their returns (with the parts), money and charges.
const { summarise } = require('./receiptRent');
const { KINDS, partsBack } = require('./stockBack');
const { pending } = require('./receiptMoney');

const num = v => Number(v) || 0;
const inr = n => '₹' + num(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const day = d => (d && !isNaN(new Date(d)) ? new Date(d).toISOString().slice(0, 10) : '');
const nice = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });   // form dates are India time kept as UTC
const clean = s => String(s == null ? '' : s).replace(/\s*\(\s*-?\d+(\.\d+)?\s*in\s*stock\s*\)/i, '').trim();
const real = list => (list || []).filter(Boolean);

function scaffRent(s) {
  const first = num(s.rentmultipledayscaffolding), days = num(s.numberofdayscaffolding), after = num(s.rateafterdayscaffolding);
  if (days <= 1) return !after || after === first ? inr(first) + ' a day' : inr(first) + ' first day, then ' + inr(after) + ' a day';
  return inr(first) + ' for ' + days + ' days, then ' + inr(after) + ' a day';
}

// Every item line: how many given, back and still out, and the parts of sets
function lines(r) {
  const list = real(r.generalitemreceipt).map(g => {
    const back = real(g.onngoing).reduce((s, x) => s + num(x.quantity), 0), given = num(g.Quantity);
    return { id: String(g._id), name: clean(g.itemoutname), given, back, out: Math.max(0, given - back), rent: inr(g.rent) + ' a day', at: g.Dateandtime, set: false, parts: [], missing: [], unwritten: false };
  });
  [[KINDS.farma, f => 'Farma ' + f.length1farma + ' × ' + f.length2farma + (f.heightfarma ? ' (' + f.heightfarma + ')' : ''), f => inr(f.rentpersetfarma) + ' a day'],
    [KINDS.scaffolding, s => 'Scaffolding ' + [s.lengthoutscaffolding, s.heightoutscaffolding, s.breadthscaffolding].filter(Boolean).map(x => x + "'").join(' × '), scaffRent]].forEach(([kind, name, rent]) => {
    real(r[kind.onReceipt]).forEach(l => {
      const rets = real(l[kind.returns]).filter(x => x._id), backs = rets.map(x => partsBack(kind, l, x));
      const given = num(l[kind.sets]), back = rets.reduce((s, x) => s + num(x[kind.sets]), 0);
      const parts = kind.parts.map((p, k) => { const g = num(l[p.out]), b = backs.reduce((s, q) => s + q[k], 0); return { key: p.out, label: p.label, given: g, back: b, out: Math.max(0, g - b) }; }).filter(p => p.given > 0);
      const out = Math.max(0, given - back);
      list.push({ id: String(l._id), name: name(l), given, back, out, rent: rent(l), at: l[kind.given], set: true, parts,
        missing: out ? [] : parts.filter(p => p.out > 0), unwritten: !out && parts.length > 0 && parts.every(p => !p.back) });
    });
  });
  const first = day(r.receiptdate);
  list.forEach(l => { l.from = day(l.at) && day(l.at) !== first ? nice(l.at) : ''; l.done = l.given > 0 && !l.out && !l.missing.length; });
  return list;
}

const signed = (type, amount) => (type === 'pay' ? -num(amount) : type === 'return' ? num(amount) : 0);
const words = (type, amount) => (type === 'pay' ? 'Customer to pay ' + inr(amount) : type === 'return' ? 'We return ' + inr(amount) : type === 'settled' ? 'Nothing to pay' : '');

function settle(r, given) {
  const bill = given || summarise(r), all = lines(r), out = all.filter(l => l.out > 0), missing = all.filter(l => l.missing.length), closed = Number(r.final) === 1;
  const stopped = all.length > 0 && !out.length;                         // every set and item is back: no more rent
  const left = Math.round(bill.remaining);                               // + we return, - customer pays
  const type = ['pay', 'return', 'settled'].includes(r.materialSettlementType) && (r.materialSettlementType === 'settled' || num(r.materialSettlementAmount) > 0) ? r.materialSettlementType : null;
  const amount = type === 'settled' ? 0 : num(r.materialSettlementAmount), seen = r.materialSettlementBill;
  // Checked amounts from before 26 Dec 2026 have no "seen" bill: they count while they are the same as the bill
  const same = type && (seen == null ? signed(type, amount) === left : num(seen) === left);
  const state = closed ? 'closed' : !stopped ? 'out' : same ? 'ok' : type ? 'again' : 'check';
  return {
    lines: all, closed, stopped, state, left, bill,
    received: closed || (stopped && (!missing.length || !!r.materialReceived)),
    ticked: !!r.materialReceived,
    out: out.map(l => l.name + ' ' + l.out),
    missing: missing.map(l => (l.unwritten ? l.name + ': parts not written' : l.missing.map(p => p.label + ' ' + p.out).join(', '))),
    type: state === 'ok' ? type : null, words: state === 'ok' ? words(type, amount) : '',
    old: type && state !== 'ok' ? words(type, amount) : '', special: state === 'ok' && signed(type, amount) !== left
  };
}

// What the window "Check amount" shows
const dataOf = (r, st) => ({
  id: String(r._id), no: r.receiptChallannumber || '', client: (r.receiptclientname && r.receiptclientname.clientName) || '',
  rent: inr(Math.round(st.bill.rent)), extra: st.bill.extra ? inr(st.bill.extra) : '', due: inr(Math.round(st.bill.due)), advance: inr(st.bill.advance), promised: pending(r) ? inr(pending(r)) : '',
  left: st.left, result: words(st.left > 0 ? 'return' : st.left < 0 ? 'pay' : 'settled', Math.abs(st.left)), state: st.state, words: st.words, old: st.old, special: st.special,
  by: r.materialSettlementBy || '', at: r.materialSettlementAt ? new Date(r.materialSettlementAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) : '',
  note: r.materialSettlementComment || '', missing: st.missing, ticked: st.ticked
});
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The labels and the button, for the receipt list and (wide) for the receipt page
function label(r, st, wide) {
  if (st.closed) return wide ? '<div class="st-box"><span class="st ok">✓ Closed, all material received</span></div>' : '';
  const some = st.out.slice(0, 3).join(', ') + (st.out.length > 3 ? ' + ' + (st.out.length - 3) + ' more' : '');
  const h = [];
  if (st.received) h.push('<span class="st ok">✓ All material received</span>');
  if (st.state === 'out' && wide && st.out.length) h.push('<span class="st wait">Material still out<small>' + esc(some) + '</small></span>');
  if (st.state === 'out' && st.ticked) h.push('<div class="st-n">Ticked as received, but not written as returned' + (wide ? '' : ': ' + esc(some)) + '</div>');
  if (st.missing.length && !st.received) h.push('<div class="st-n">Parts not back: ' + esc(st.missing.join('; ')) + '</div>');
  if (st.state === 'check') h.push('<button type="button" class="st st-b">Check amount</button>');
  if (st.state === 'again') h.push('<button type="button" class="st st-b">Check amount again</button>');
  if (st.state === 'ok') h.push('<button type="button" class="st st-b ' + st.type + '">' + esc(st.words) + '<small>✓ ' + (r.materialSettlementBy ? 'Checked by ' + esc(r.materialSettlementBy) : 'Checked') + (st.special ? ', special amount' : '') + '</small></button>');
  return '<div class="st-box' + (wide ? ' wide' : '') + '" data-state="' + st.state + '" data-check="' + esc(JSON.stringify(dataOf(r, st))) + '">' + h.join(' ') + '</div>';
}

// In the item table: "Issued / Returned / Balance" of the sets, and what came back of one part (the balance only when some are still out)
const RET = b => '<span class="it-b">Returned: ' + b + '</span>', BAL = o => (o ? '<br><span class="it-o">Balance: ' + o + '</span>' : '');
const sets = l => (l.back ? '<strong>Issued:</strong> ' + l.given + ' Set<br>' + RET(l.back) + BAL(l.out) : l.given + ' Set');
function back(l, key) {
  const p = l.parts.find(x => x.key === key);
  return p && l.parts.some(x => x.back) ? '<br>' + RET(p.back) + BAL(p.out) : '';
}

module.exports = { settle, label, sets, back, lines, inr, words };
