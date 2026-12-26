// The daybook line of a new receipt, written from what was really saved:
// New Receipt TT/7288 for Harminder, 21B/37 · Farma 9" × 12" × 6ft: 6 sets, ₹70 a day (9": 12, 15": 12) · advance ₹5,000 pending
const S = v => String(v == null ? '' : v).trim(), num = v => Number(v) || 0;
const rs = n => '₹' + num(n).toLocaleString('en-IN');
const count = (n, one) => num(n) + ' ' + one + (num(n) === 1 ? '' : 's');
const parts = list => { const l = list.filter(x => num(x[1])).map(x => x[0] + ': ' + num(x[1])); return l.length ? ' (' + l.join(', ') + ')' : ''; };
const rate = n => (num(n) ? ', ' + rs(n) + ' a day' : ', no rent written');

function lineFor(r) {
  const c = r.receiptclientname || {}, out = [];
  (r.generalitemreceipt || []).filter(Boolean).forEach(g => out.push(S(g.itemoutname).replace(/\s*\(\s*-?\d+(\.\d+)?\s*in\s*stock\s*\)/i, '') + ': ' + num(g.Quantity) + rate(g.rent)));
  (r.farmaitemreceipt || []).filter(Boolean).forEach(f => out.push('Farma ' + [f.length1farma, f.length2farma, S(f.heightfarma).replace(/^height\s*/i, '')].map(S).filter(Boolean).join(' × ') + ': ' + count(f.noofsetsfarma, 'set') + rate(f.rentpersetfarma) +
    parts([9, 12, 15, 18, 21, 24, 27].map(n => [n + '"', f['plate' + n + 'inchfarma']]))));
  if (num(r.nutboltfarma) || num(r.keyfarma)) out.push('nut bolts ' + num(r.nutboltfarma) + ', keys ' + num(r.keyfarma));
  (r.scaffoldingitemreceipt || []).filter(Boolean).forEach(s => out.push('Scaffolding ' + [s.lengthoutscaffolding, s.breadthscaffolding, s.heightoutscaffolding].filter(num).map(n => n + 'ft').join(' × ') + ': ' + count(s.quantityscaffolding, 'set') +
    (num(s.rentmultipledayscaffolding) ? ', ' + rs(s.rentmultipledayscaffolding) + ' for ' + count(s.numberofdayscaffolding, 'day') : '') + (num(s.rateafterdayscaffolding) ? ', then ' + rs(s.rateafterdayscaffolding) + ' a day' : '') +
    parts([['cuplock 10ft', s.cuplock10ftno], ['8ft', s.cuplock8ftno], ['5ft', s.cuplock5ftno], ['ledger 6.5ft', s.ledger6ft5inchno], ['ledger 5ft', s.ledger5ftno], ['ledger 3ft', s.ledger3ftno], ['ledger 1.5ft', s.ledger1_5ftno], ['pins', s.pinscaffoldingno], ['wooden chali', s.woodernchaliscaffolding], ['steel chali', s.steelchalscaffolding], ['base jack', s.basejackno], ['wheels', s.wheelscaffolding]])));
  const costs = (r.additionalcharges || []).filter(Boolean).reduce((s, x) => s + num(x.additionalchargesCost), 0);
  if (costs) out.push('other charges ' + rs(costs));
  const adv = (r.moneyreceipt || []).filter(m => m && num(m.amount) > 0 && m.inandout === 1).map(m => rs(m.amount) + ' ' + ({ paytm: 'Paytm', pending: 'pending' }[S(m.modeofpayment).toLowerCase()] || 'cash'));
  return ['New Receipt ' + S(r.receiptChallannumber) + ' for ' + ([S(c.clientName), S(c.address)].filter(Boolean).join(', ') || 'no name'), ...(out.length ? out : ['no items']), adv.length ? 'advance ' + adv.join(' + ') : 'no advance'].join(' · ');
}

module.exports = { lineFor };
