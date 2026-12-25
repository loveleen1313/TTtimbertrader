// "Check amount" on receipts (labels from routes/settle.js): shows the bill, then Amount is OK, or another amount.
// Until it is checked, the amount is not shown on the receipt or in the list.
(function () {
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const win = make('dialog', 'ck'); win.setAttribute('aria-labelledby', 'ckTitle');
  win.innerHTML = '<button type="button" class="ck-x" aria-label="Close">×</button><h2 id="ckTitle"></h2><p class="ck-who"></p><dl></dl><p class="ck-res"></p><p class="ck-say"></p>' +
    '<div class="ck-miss"><p></p><label><input type="checkbox"> These parts are settled (came back, or the customer paid)</label></div>' +
    '<p class="ck-err" role="alert" hidden></p><button type="button" class="ck-ok">✓ Amount is OK</button>' +
    '<div class="ck-row"><a target="_blank" rel="noopener">See the bill</a><button type="button" class="ck-oth">Different amount</button><button type="button" class="ck-rem">Remove the check</button></div>' +
    '<form class="ck-form" hidden><label>Who pays<select><option value="return">We return to the customer</option><option value="pay">Customer pays us</option><option value="settled">Nothing to pay</option></select></label>' +
    '<label class="ck-am">Amount ₹<input inputmode="decimal" maxlength="12"></label><label>Why<input class="ck-note" maxlength="300" placeholder="e.g. discount given"></label><button class="ck-save">Save this amount</button></form>';
  document.body.append(win);
  const $ = s => win.querySelector(s), form = $('form'), sel = $('select'), am = $('.ck-am input'), note = $('.ck-note'), miss = $('.ck-miss'), tick = miss.querySelector('input'), err = $('.ck-err');
  let box = null, d = null, busy = false;

  function open(b) {
    box = b; d = JSON.parse(b.dataset.check); err.hidden = true; form.hidden = true;
    $('h2').textContent = d.no; $('.ck-who').textContent = d.client;
    const dl = $('dl'); dl.replaceChildren();
    [['Rent', d.rent], ['Additional charges', d.extra], ['Total bill', d.due, 1], ['Advance received', d.advance], ['Promised, not received yet', d.promised]].forEach(x => { if (x[1]) { const r = make('div', x[2] ? 'b' : ''); r.append(make('dt', '', x[0]), make('dd', '', x[1])); dl.append(r); } });
    $('.ck-res').textContent = d.result; $('.ck-res').className = 'ck-res ' + (d.left > 0 ? 'return' : d.left < 0 ? 'pay' : 'settled');
    const who = (d.by ? 'Checked by ' + d.by : 'Checked') + (d.at ? ', ' + d.at : '');
    $('.ck-say').textContent = (d.state === 'ok' ? who + (d.special ? '. Special amount: ' + d.words : '') + (d.note ? ' (' + d.note + ')' : '') + '.' : d.old ? 'Written before: ' + d.old + '. It is not the same as the bill now' + (d.note ? ' (' + d.note + ')' : '') + '.' : '');
    miss.hidden = !d.missing.length; miss.querySelector('p').textContent = 'Not written as returned: ' + d.missing.join('; '); tick.checked = d.ticked;
    $('.ck-ok').hidden = d.state === 'ok' && !d.special; $('.ck-ok').textContent = '✓ Amount is OK'; $('.ck-rem').hidden = !(d.state === 'ok' || d.old);
    $('a').href = '/print3/' + d.id; sel.value = d.left < 0 ? 'pay' : 'return'; am.value = ''; note.value = ''; amount();
    win.showModal();
  }
  function amount() { $('.ck-am').hidden = sel.value === 'settled'; }
  async function save(what, more) {
    if (busy) return; busy = true; err.hidden = true;
    try {
      const body = Object.assign({ what, seen: d.left, wide: box.classList.contains('wide') }, d.missing.length ? { parts: tick.checked } : {}, more);
      const r = await fetch('/update-material-settlement/' + d.id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { throw new Error('No internet. It was not saved.'); });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'It was not saved. Please try again.');
      const t = document.createElement('template'); t.innerHTML = j.html; const now = t.content.firstElementChild, row = box.closest('tr.receipt-row');
      box.replaceWith(now); win.close();
      if (row) { row.dataset.settlement = j.type || (j.state === 'check' || j.state === 'again' ? 'check' : 'unassigned'); row._searchText = null; count(); }
      const b = now.querySelector('.st-b'); if (b) b.focus({ preventScroll: true });
    } catch (e) { err.textContent = e.message; err.hidden = false; }
    busy = false;
  }
  document.addEventListener('click', e => { const b = e.target.closest('.st-b'); if (b) open(b.closest('.st-box')); });
  win.addEventListener('click', e => { if (e.target === win) win.close(); });
  $('.ck-x').addEventListener('click', () => win.close());
  $('.ck-ok').addEventListener('click', () => save('ok'));
  $('.ck-rem').addEventListener('click', () => save('remove'));
  $('.ck-oth').addEventListener('click', () => { form.hidden = !form.hidden; if (!form.hidden) { form.scrollIntoView({ block: 'nearest' }); am.focus(); } });
  sel.addEventListener('change', amount);
  form.addEventListener('submit', e => { e.preventDefault(); save('other', { type: sel.value, amount: am.value.replace(/[,\s₹]/g, ''), note: note.value }); });

  // The list: "To check 31" shows only the receipts nobody checked yet
  const btn = document.getElementById('rlCheckBtn'), all = document.getElementById('filterAllReceipts'), boxes = [...document.querySelectorAll('.receipt-status-filter')];
  function count() {
    if (!btn) return;
    const n = document.querySelectorAll('tr.receipt-row[data-settlement="check"]').length, on = btn.getAttribute('aria-pressed') === 'true';
    btn.hidden = !n && !on; document.getElementById('rlCheckN').textContent = n;
  }
  if (btn) {
    btn.addEventListener('click', () => {
      const on = btn.getAttribute('aria-pressed') !== 'true'; btn.setAttribute('aria-pressed', on);
      if (all && boxes.length) { boxes.forEach(b => { b.checked = !on || b.value === 'check'; }); boxes[0].dispatchEvent(new Event('change', { bubbles: true })); }
    });
    boxes.forEach(b => b.addEventListener('change', () => btn.setAttribute('aria-pressed', boxes.every(x => x.checked === (x.value === 'check')))));
    if (all) all.addEventListener('change', () => btn.setAttribute('aria-pressed', 'false'));
    count();
  }
})();
