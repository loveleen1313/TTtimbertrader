// Scaffolding parts filled in from length, height and quantity (New receipt and Add scaffolding).
// The formula is for one set; the parts written are for all sets.
(function () {
  const PARTS = { cuplock10: 'Cuplock10ftscaffolding[]', cuplock5: 'Cuplock5ftscaffolding[]', ledger5: 'ledger5ftscaffolding[]', ledger3: 'ledger3ftscaffolding[]', pin: 'pinscaffolding[]' };

  function oneSet(length, height) {
    const p = {}, last = length % 10;
    if (length % 5 === 0 && height % 5 === 0) {
      const legs = (length / 5 + 1) * 2;
      if (height % 10 === 0) { p.cuplock10 = legs * (height / 10); p.pin = legs * (height / 10 - 1); }
      else { p.cuplock10 = legs * ((height - 5) / 10); p.cuplock5 = legs; }
      p.ledger5 = (length / 5) * 4 * (height / 10);
      p.ledger3 = (length / 5) * 2 * (height / 10) + (height / 10) * 2;
    } else if ((last === 3 || last === 8) && height % 5 === 0) {
      const legs = ((length + 2) / 5 + 1) * 2;
      if (height % 10 === 0) { p.cuplock10 = legs * (height / 10); p.pin = (length / 5 + 1) * 2 * ((height - 10) / 10); }
      else { p.cuplock10 = legs * ((height - 5) / 10); p.pin = p.cuplock10; p.cuplock5 = legs; }
      p.ledger5 = ((length - 3) / 5) * 4 * (height / 10);
      p.ledger3 = ((length - 3) / 5) * 2 * (height / 10) + (height / 10) * 2 + (height / 10) * 6;
    } else if (length % 6.5 === 0 && length !== 65) {
      p.cuplock10 = (length / 6.5 + 1) * 2 * ((height - 5) / 10);
    }
    return p;
  }

  // The row an input belongs to: up to the first box that holds the length and the parts
  function rowOf(el) {
    while (el && !(el.querySelector('[name="length[]"]') && el.querySelector('[name="' + PARTS.pin + '"]'))) el = el.parentElement;
    return el;
  }

  function fill(row, sizeChanged) {
    const get = n => row.querySelector('[name="' + n + '"]'), sets = Math.max(1, Math.floor(Number(get('quantityscaffolding[]').value)) || 1);
    const length = parseFloat(get('length[]').value), height = parseFloat(get('height[]').value), p = length && height ? oneSet(length, height) : {};
    for (const k in PARTS) {
      const box = get(PARTS[k]); if (!box) continue;
      // Changing the quantity leaves a number typed by hand as it is
      if (!sizeChanged && box.value !== (box.dataset.auto || '')) continue;
      box.value = box.dataset.auto = p[k] == null || isNaN(p[k]) ? '' : String(Math.round(p[k] * sets * 100) / 100);
    }
    const q = get('quantityscaffolding[]'); let note = q.parentElement.querySelector('.sets-note');
    if (!note) { note = document.createElement('small'); note.className = 'sets-note'; note.style.cssText = 'display:block;margin-top:4px;font-size:12px;font-weight:600;color:#067647'; q.after(note); }
    note.textContent = sets > 1 && length && height ? 'Parts below are for all ' + sets + ' sets' : '';
  }

  document.addEventListener('input', e => {
    const n = e.target.name;
    if (n !== 'length[]' && n !== 'height[]' && n !== 'quantityscaffolding[]') return;
    const row = rowOf(e.target);
    if (row) fill(row, n !== 'quantityscaffolding[]');
  });
  window.ttScaffOneSet = oneSet;
})();
