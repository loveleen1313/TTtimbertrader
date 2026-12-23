// Closing a joint bill: shows how one payment is shared out between the receipts (same rule as on the server)
(function () {
  const $ = id => document.getElementById(id), f = $('jcForm'), d = JSON.parse($('jcData').textContent), mt = $('jcMt');
  const rs = n => '₹' + Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const paise = n => Math.round(n * 100) / 100, sum = l => paise(l.reduce((s, n) => s + n, 0));
  const early = i => (mt && mt.checked && f.returnAll.checked ? d.less[i] : 0);   // came before 10 am: today is not counted
  let balances = d.balances, net = sum(balances);
  const say = n => (n > 0 ? rs(n) + ' in' : n < 0 ? rs(n) + ' out' : '₹0');
  let pay = null; const amount = () => (pay && pay.valid() ? pay.net() : null);
  const now = new Date(Date.now() + 5.5 * 36e5); f.when.value = now.toISOString().slice(0, 16);
  function show() {
    const paid = amount(), cells = document.querySelectorAll('.jc-share'), share = paid == null ? [] : window.jointSplit(balances, paid);
    cells.forEach((c, i) => { c.textContent = paid == null ? '' : say(share[i]); });
    $('jcNet').textContent = paid == null ? '' : say(paid);
    $('jcGo').disabled = paid == null;
  }
  pay = window.ttPay($('payLines'), () => show()); pay.setBill(net);
  if (mt) {
    const bal = n => (n > 0 ? rs(n) + ' to take' : n < 0 ? rs(n) + ' to give' : 'Settled');
    const figures = () => {
      $('jcMtRow').hidden = !f.returnAll.checked;
      const rents = d.rents.map((n, i) => paise(n - early(i)));
      balances = d.balances.map((n, i) => paise(n - early(i))); net = sum(balances);
      document.querySelectorAll('.jc-rent').forEach((c, i) => { c.textContent = rs(rents[i]); });
      document.querySelectorAll('.jc-bal').forEach((c, i) => { c.textContent = bal(balances[i]); });
      $('jcRent').textContent = rs(sum(rents)); $('jcBal').textContent = bal(net);
      pay.setBill(net);   // an amount typed by hand is not changed
    };
    f.returnAll.addEventListener('change', figures);
    window.ttMt(mt, f.when, figures);
  }
  f.addEventListener('submit', e => {
    const p = amount(), l = pay.say();
    if (p == null) { e.preventDefault(); pay.focusBad(); return; }
    if (!confirm((p > 0 ? 'Take ' + rs(p) + ' from ' : p < 0 ? 'Give back ' + rs(p) + ' to ' : l.length ? 'Settle ₹0 with ' : 'No money for ') + (d.name || 'the customer') + (l.length ? '\n\n' + l.join('\n') + '\n' : '') + '\nand close ' + d.nos.join(', ') + '?')) e.preventDefault();
  });
})();
