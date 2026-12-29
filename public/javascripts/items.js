// All items (views/productall.ejs): search, groups, sorting, changing a price, delete.
(function () {
  const $ = id => document.getElementById(id), body = document.querySelector('#itTable tbody'), rows = [...body.rows], find = $('itFind'), sort = $('itSort'), say = $('itSay');
  const flat = s => s.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim(), tight = s => s.toLowerCase().replace(/[^a-z0-9.]/g, '');
  const money = v => '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  let group = '';

  function show() {
    const words = flat(find.value).split(' ').filter(Boolean); let n = 0;
    rows.forEach(r => { const name = tight(r.cells[0].textContent), on = (!group || r.dataset.group === group) && words.every(w => name.includes(w)); r.hidden = !on; if (on) n++; });
    $('itNone').hidden = n > 0;
  }
  function order() {
    const k = sort.value, num = r => (r.dataset[k] === '' ? -1 : Number(r.dataset[k]));
    const by = !k ? () => 0 : k === 'name' ? (a, b) => a.dataset.name.localeCompare(b.dataset.name, 'en', { numeric: true, sensitivity: 'base' }) : (a, b) => num(b) - num(a);
    rows.sort((a, b) => by(a, b) || a.dataset.i - b.dataset.i); body.append(...rows);
  }
  find.addEventListener('input', show); sort.addEventListener('change', order);
  const tabs = [...document.querySelectorAll('[data-group][aria-pressed]')];
  tabs.forEach(b => b.addEventListener('click', () => { group = b.dataset.group; tabs.forEach(x => x.setAttribute('aria-pressed', String(x === b))); show(); }));
  // coming back to this page, the browser fills the old search in again
  addEventListener('pageshow', () => { show(); order(); });

  // ---- a price ----
  const dlg = $('itDlg'), input = $('itValue'), err = $('itErr'), save = $('itSave'); let now = null;
  body.addEventListener('click', e => {
    const p = e.target.closest('.it-p'), d = e.target.closest('.it-del'), r = e.target.closest('tr');
    if (p) { now = p; $('itDlgName').textContent = r.dataset.name; $('itDlgWhat').textContent = (p.dataset.field === 'rentPrice' ? 'Rent per day' : 'Selling price') + ' ₹'; input.value = p.dataset.value; err.textContent = ''; dlg.showModal(); input.select(); }
    if (d) {
      const out = Number(r.dataset.out), more = out > 0 ? '\n' + out.toLocaleString('en-IN') + ' are with customers now.' : '';
      if (confirm('Delete ' + r.dataset.name + ' from the item list?' + more + (d.dataset.base ? '\nScaffolding and farma receipts need this item. Without it they may not save.' : ''))) location.href = '/deleteitem/' + r.dataset.id;
    }
  });
  $('itCancel').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  $('itForm').addEventListener('submit', async e => {
    e.preventDefault(); if (save.disabled) return;
    const v = input.value.replace(/[,₹\s]/g, ''), p = now;
    if (v !== '' && !(Number(v) >= 0)) { err.textContent = 'Please write the price as a number.'; input.focus(); return; }
    if (v === p.dataset.value) return dlg.close();
    save.disabled = true; err.textContent = '';
    try {
      const r = await fetch('/updateprice', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ id: p.closest('tr').dataset.id, field: p.dataset.field, value: v, clear: v === '' }) }).catch(() => { throw new Error('No internet. Please press Save again.'); });
      const j = await r.json().catch(() => ({})); if (!r.ok || !j.success) throw new Error(j.error || 'It was not saved. Please try again.');
      p.dataset.value = v === '' ? '' : String(Number(v)); p.textContent = v === '' ? 'Add' : money(v); p.classList.toggle('none', v === ''); p.classList.add('saved'); setTimeout(() => p.classList.remove('saved'), 2500);
      p.closest('tr').dataset[p.dataset.field === 'rentPrice' ? 'rent' : 'sell'] = p.dataset.value; dlg.close();
    } catch (x) { err.textContent = x.message; }
    save.disabled = false;
  });
})();
