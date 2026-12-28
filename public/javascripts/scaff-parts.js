// Scaffolding parts filled in from length, height, breadth and quantity (New receipt and Add scaffolding).
// The formula is for one set; the parts written are for all sets.
(function () {
  const PARTS = { cuplock10: 'Cuplock10ftscaffolding[]', cuplock8: 'Cuplock8ftscaffolding[]', cuplock5: 'Cuplock5ftscaffolding[]', ledger5: 'ledger5ftscaffolding[]', ledger3: 'ledger3ftscaffolding[]', ledger65: 'ledger6.5ftscaffolding[]', pin: 'pinscaffolding[]' };
  const OFTEN_BY_HAND = ['cuplock8', 'ledger65'];

  // Which ledgers make the length. First choice 5 + 5 + 3; when that is not possible, or not in stock (with65), 6.5 ft ones.
  //   13 = 5 + 5 + 3, or 6.5 + 6.5      26.5 = 5 + 5 + 5 + 5 + 6.5      null: cannot be made
  function bays(length, with65) {
    const half = length * 2;                      // counted in half feet: 5 = 10, 3 = 6, 6.5 = 13
    if (!(length > 0) || half % 1) return null;
    if (!with65 && half % 10 === 0) return { five: half / 10, three: 0, six: 0 };
    if (!with65 && half % 10 === 6) return { five: (half - 6) / 10, three: 1, six: 0 };
    for (const three of [0, 1]) for (let six = 1; six * 13 + three * 6 <= half; six++) {
      const rest = half - six * 13 - three * 6;
      if (rest % 10 === 0) return { five: rest / 10, three, six };
    }
    return null;
  }
  // The breadth is made the same way: 3, 5 or 6.5 is one ledger across, 10 = 5 + 5, 8 = 5 + 3 (6 is written for 6.5)
  const acrossBays = breadth => bays(breadth === 6 ? 6.5 : breadth);
  const words = b => [[5, b.five], [6.5, b.six], [3, b.three]].filter(x => x[1]).map(([ft, n]) => (n > 4 ? ft + ' × ' + n : Array(n).fill(ft).join(' + '))).join(' + ');

  // One set
  //   Legs stand in rows along the length, one leg more than the bays. Two rows; a breadth of 5 + 5 has a third row in the middle, used by both sides.
  //   Height: 10 ft cuplocks with a 5 ft or 8 ft one on top. Ledgers go round at two levels for every 10 ft; an 8 ft cuplock counts like a 10 ft one.
  //   Pins: one on each leg wherever two cuplocks join, so 8 ft long has the same pins as 10 ft, and 18 ft high the same as 20 ft.
  function oneSet(length, height, breadth, with65) {
    const a = acrossBays(breadth === undefined ? 3 : breadth), b = bays(length, with65), top8 = height % 10 === 8, top5 = height % 10 === 5;
    if (!a || !b || !(height > 0) || !(height % 5 === 0 || top8)) return {};   // written by hand
    const p = {}, count = x => x.five + x.three + x.six, inRow = count(b) + 1, rows = count(a) + 1, legs = inRow * rows, tens = Math.floor(height / 10), levels = top8 ? (tens + 1) * 2 : height / 5;
    p.cuplock10 = legs * tens;
    if (top5) p.cuplock5 = legs;
    if (top8) p.cuplock8 = legs;
    p.pin = legs * (tens + (top5 || top8 ? 1 : 0) - 1);
    // along every row of legs, then across at every leg of a row
    for (const [k, n] of [['ledger5', 'five'], ['ledger3', 'three'], ['ledger65', 'six']]) p[k] = (b[n] * rows + a[n] * inRow) * levels;
    if (!p.ledger65) delete p.ledger65;
    return p;
  }

  // The row an input belongs to: up to the first box that holds the length and the parts
  function rowOf(el) {
    while (el && !(el.querySelector('[name="length[]"]') && el.querySelector('[name="' + PARTS.pin + '"]'))) el = el.parentElement;
    return el;
  }

  // Compact lines (calc-rows.css), with the notes, the 6.5 ft choice and the 3D button on a thin line above the parts
  const NOTED = ['length[]', 'height[]', 'breadthscaffolding[]', 'quantityscaffolding[]'];
  function tidy(row) {
    if (!row || row.classList.contains('tight')) return;
    const line = n => row.querySelector('[name="' + n + '"]').closest('#linehorizontal'), bar = document.createElement('div'), ticks = row.querySelector('#options-container');
    row.classList.add('tight'); row.querySelectorAll('input').forEach(e => { e.autocomplete = 'off'; });
    line('length[]').classList.add('smain'); line('ratemultipledayscaffolding[]').classList.add('srate');
    line(PARTS.pin).classList.add('sparts'); line('wheelscaffolding[]').classList.add('sparts');
    bar.className = 'tbar'; for (const n of NOTED) { const e = document.createElement('small'); e.className = 'sets-note'; e.dataset.n = n; bar.append(e); }
    line(PARTS.pin).before(bar); if (ticks) { ticks.classList.add('sticks'); line('ratemultipledayscaffolding[]').after(ticks); }
  }
  const tidyAll = () => document.querySelectorAll('[name="length[]"]').forEach(e => tidy(rowOf(e)));

  function say(input, text, warn) {
    tidy(rowOf(input)); const note = rowOf(input).querySelector('.sets-note[data-n="' + input.name + '"]');
    note.style.cssText = 'font-size:13px;font-weight:600;color:' + (warn ? '#b54708' : '#067647') + (text ? '' : ';display:none');
    note.textContent = text;
    return note;
  }

  function fill(row, sizeChanged) {
    const get = n => row.querySelector('[name="' + n + '"]'), num = n => parseFloat(get(n).value), sets = Math.max(1, Math.floor(num('quantityscaffolding[]')) || 1);
    const length = Number(get('length[]').value), height = Number(get('height[]').value), breadth = get('breadthscaffolding[]').value.trim() === '' ? 3 : num('breadthscaffolding[]');
    const ready = length > 0 && height > 0, other = bays(length) && bays(length).three ? bays(length, true) : null, with65 = !!other && row.dataset.with65 === '1';
    const p = ready ? oneSet(length, height, breadth, with65) : {};
    for (const k in PARTS) {
      const box = get(PARTS[k]); if (!box) continue;
      // Changing the quantity or breadth leaves a number typed by hand as it is
      if ((!sizeChanged || OFTEN_BY_HAND.includes(k)) && box.value !== (box.dataset.auto || '')) continue;
      box.value = box.dataset.auto = p[k] == null ? '' : String(p[k] * sets);
    }
    const b = bays(length, with65), note = say(get('length[]'), !ready ? '' : b ? words(b) : length + ' ft: write the parts by hand', !b);
    if (ready && other && note) {   // a choice, when 5 and 3 ft ledgers are not in stock
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'use65';
      btn.style.cssText = 'display:inline-block;width:auto;margin:0 0 0 10px;padding:5px 10px;border:1px solid #2563eb;border-radius:8px;background:#fff;color:#2563eb;font:inherit;font-size:12px;font-weight:600;cursor:pointer';
      btn.textContent = 'Use ' + words(with65 ? bays(length) : other);
      btn.addEventListener('click', () => { row.dataset.with65 = with65 ? '' : '1'; fill(row, true); });
      note.append(btn);
    }
    say(get('height[]'), ready && !(height % 5 === 0 || height % 10 === 8) ? height + ' ft: write the parts by hand' : '', true);
    const a = acrossBays(breadth), parts = a ? a.five + a.three + a.six : 0;
    say(get('breadthscaffolding[]'), !ready || parts === 1 ? '' : a ? words(a) + ', ' + (parts + 1) + ' rows of legs' : breadth + ' ft: write the parts by hand', !a);
    say(get('quantityscaffolding[]'), ready && sets > 1 ? 'Parts below are for all ' + sets + ' sets' : '');
    row.ttSize = { ready, length, height, breadth, with65, sets };
    tell(row);
  }

  // For the 3D picture (scaff-3d.js): the size, and the chalis and wheels typed for all sets
  const EXTRA = { wood: 'Woodernchali[]', steel: 'Steelchali[]', wheel: 'wheelscaffolding[]' };
  function tell(row) {
    const count = n => { const e = row.querySelector('[name="' + n + '"]'); return Math.max(0, Math.floor(e ? e.value : 0) || 0); };
    row.dispatchEvent(new CustomEvent('ttscaff', { bubbles: true, detail: { ...row.ttSize, wood: count(EXTRA.wood), steel: count(EXTRA.steel), wheel: count(EXTRA.wheel) } }));
  }

  document.addEventListener('input', e => {
    const n = e.target.name;
    if (Object.values(EXTRA).includes(n)) { const row = rowOf(e.target); if (row && row.ttSize) tell(row); return; }
    if (n !== 'length[]' && n !== 'height[]' && n !== 'breadthscaffolding[]' && n !== 'quantityscaffolding[]') return;
    const row = rowOf(e.target); if (!row) return;
    if (n === 'length[]') row.dataset.with65 = '';
    fill(row, n === 'length[]' || n === 'height[]');
  });
  const rows = document.querySelector && document.querySelector('#form-rowsss, div#form-rows');
  if (rows) { tidyAll(); new MutationObserver(tidyAll).observe(rows, { childList: true }); }
  window.ttScaffOneSet = oneSet;
  window.ttScaffAcross = acrossBays;
  window.ttScaffBays = (l, w, raw) => { const b = bays(l, w); return raw || !b ? b : words(b); };
})();
