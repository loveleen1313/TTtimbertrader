// Change a sale (views/saleedit.ejs): lines, total, and the money received, which follows the total until somebody types it.
(function () {
  const $ = id => document.getElementById(id), form = $('slForm'), f = form.elements, err = $('slErr'), save = $('slSave');
  const num = v => { const s = String(v).replace(/[,₹\s]/g, ''); return s === '' ? NaN : Number(s); };
  const money = n => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const lines = kind => [...form.querySelectorAll('.sl-line.' + kind)], val = (l, k) => l.querySelector('[data-k=' + k + ']').value.trim();
  const prices = new Map([...$('slNames').options].map(o => [o.value.toLowerCase(), o.dataset.p]));
  let follow = !!form.dataset.same;

  function sum() {
    let t = 0;
    [...lines('item'), ...lines('charge')].forEach(l => { const a = (l.matches('.item') ? num(val(l, 'qty')) : 1) * num(val(l, 'price')); l.querySelector('.sl-amt').textContent = isNaN(a) ? '' : money(Math.round(a * 100) / 100); t += a || 0; });
    t = Math.round(t * 100) / 100; $('slTotal').textContent = money(t);
    if (!f.received) return;
    if (follow) f.received.value = t;
    const got = num(f.received.value) || 0;
    $('slHint').textContent = got === t ? '' : got ? 'The total is ' + money(t) + '.' : 'No money is written for this sale.';
  }
  form.addEventListener('input', e => { if (e.target.name === 'received') follow = false; sum(); });
  form.addEventListener('change', e => {   // an item of the list was chosen: its selling price, if no price is written
    if (e.target.dataset.k !== 'name') return;
    const p = e.target.closest('.sl-line').querySelector('[data-k=price]'), known = prices.get(e.target.value.trim().toLowerCase());
    if (p && !p.value && known) { p.value = known; sum(); }
  });
  form.addEventListener('click', e => {
    const add = e.target.closest('[data-add]'), del = e.target.closest('.sl-del');
    if (add) { const item = add.dataset.add === 'item', box = $(item ? 'slItems' : 'slCharges'); box.append($(item ? 'slTplItem' : 'slTplCharge').content.cloneNode(true)); box.lastElementChild.querySelector('input').focus(); }
    if (del) { const l = del.closest('.sl-line'); if (l.matches('.item') && lines('item').length === 1) { err.textContent = 'Please keep one item at least.'; return; } l.remove(); sum(); }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault(); if (save.disabled) return;
    const got = f.received ? f.received.value : '', had = Number(form.dataset.got) || 0;
    if (f.received && had && !num(got) && !confirm('Take away the money ' + money(had) + ' of this sale? It goes out of Money in/out too.')) return;
    save.disabled = true; err.textContent = '';
    const body = { state: form.dataset.state, name: f.name.value, phone: f.phone.value, gst: f.gst.value, address: f.address.value, date: f.date.value.slice(0, 16), received: got, mode: f.mode ? f.mode.value : '',
      items: lines('item').map(l => ({ name: val(l, 'name'), qty: val(l, 'qty'), price: val(l, 'price') })), charges: lines('charge').map(l => ({ id: l.dataset.id, name: val(l, 'name'), price: val(l, 'price') })) };
    try {
      const r = await fetch(form.dataset.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) }).catch(() => { throw new Error('No internet. Please press Save again.'); });
      const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || 'It was not saved. Please try again.');
      location.href = '/saleall?saved=' + j.id; return;
    } catch (x) { err.textContent = x.message; }
    save.disabled = false;
  });
  sum();
})();
