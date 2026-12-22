// Closing a joint bill: one payment is shared out so that each receipt gets its own exact amount.
// balances: what each receipt still has to pay (minus = we give back). paid: what really changes hands (minus = we give).
// The same file runs in the page (to show it) and on the server (to save it).
(function (root) {
  function jointSplit(balances, paid) {
    const out = balances.slice(), paise = n => Math.round(n * 100) / 100;
    let diff = paise(paid - out.reduce((s, n) => s + n, 0));
    const order = out.map((n, i) => i).sort((a, b) => out[b] - out[a]);   // the receipt that owes most first
    if (diff < 0) for (const i of order) {   // a discount: less from the receipts that owe
      if (diff >= 0 || out[i] <= 0) break;
      const less = Math.min(out[i], -diff);
      out[i] = paise(out[i] - less); diff = paise(diff + less);
    }
    if (diff) out[order[0]] = paise(out[order[0]] + diff);   // paid more (damage…), or we give back more than the bills say
    return out;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = jointSplit; else root.jointSplit = jointSplit;
})(this);
