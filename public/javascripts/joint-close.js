// Closing a joint bill: shows how one payment is shared out between the receipts (same rule as on the server)
(function () {
  const $ = id => document.getElementById(id), f = $('jcForm'), d = JSON.parse($('jcData').textContent), mt = $('jcMt');
  const rs = n => '₹' + Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const paise = n => Math.round(n * 100) / 100, sum = l => paise(l.reduce((s, n) => s + n, 0));
  const early = i => (mt && mt.checked && f.returnAll.checked ? d.less[i] : 0);   // came before 10 am: today is not counted
  let balances = d.balances, net = sum(balances);
  const say = n => (n > 0 ? rs(n) + ' in' : n < 0 ? rs(n) + ' out' : '₹0');
  const amount = () => { const t = f.amount.value.replace(/[,₹\s]/g, ''), n = Number(t); return t && n >= 0 ? (f.way.value === 'out' ? -n : n) : null; };
  const now = new Date(Date.now() + 5.5 * 36e5); f.when.value = now.toISOString().slice(0, 16);
  function show() {
    const paid = amount(), cells = document.querySelectorAll('.jc-share'), share = paid == null ? [] : window.jointSplit(balances, paid);
    cells.forEach((c, i) => { c.textContent = paid == null ? '' : say(share[i]); });
    $('jcNet').textContent = paid == null ? '' : say(paid);
    const diff = paid == null ? 0 : Math.round((net - paid) * 100) / 100;
    $('jcDiff').textContent = Math.abs(diff) < 1 ? '' : diff > 0 ? rs(diff) + ' less than the bill (discount).' : rs(diff) + ' more than the bill.';
    $('jcGo').disabled = paid == null;
  }
  f.addEventListener('input', show); show();
  if (mt) {
    let shown = f.amount.value;   // an amount typed by hand is never changed
    const bal = n => (n > 0 ? rs(n) + ' to take' : n < 0 ? rs(n) + ' to give' : 'Settled');
    const figures = () => {
      $('jcMtRow').hidden = !f.returnAll.checked;
      const rents = d.rents.map((n, i) => paise(n - early(i)));
      balances = d.balances.map((n, i) => paise(n - early(i))); net = sum(balances);
      document.querySelectorAll('.jc-rent').forEach((c, i) => { c.textContent = rs(rents[i]); });
      document.querySelectorAll('.jc-bal').forEach((c, i) => { c.textContent = bal(balances[i]); });
      $('jcRent').textContent = rs(sum(rents)); $('jcBal').textContent = bal(net);
      if (f.amount.value === shown) { shown = f.amount.value = String(Math.abs(Math.round(net))); f.way.value = net > 0 ? 'in' : 'out'; }
      show();
    };
    f.returnAll.addEventListener('change', figures);
    window.ttMt(mt, f.when, figures);
  }
  f.addEventListener('submit', e => {
    const p = amount(), how = f.modeofpayment.value === 'paytm' ? 'Paytm / UPI' : 'cash';
    if (!confirm((p > 0 ? 'Take ' + rs(p) + ' in ' + how + ' from ' : p < 0 ? 'Give back ' + rs(p) + ' in ' + how + ' to ' : 'No money for ') + (d.name || 'the customer') + '\nand close ' + d.nos.join(', ') + '?')) e.preventDefault();
  });
})();
