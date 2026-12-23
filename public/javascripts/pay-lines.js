// Payments when closing a receipt or a joint bill: one line for each, "+ Add payment" for more.
// A line that nobody typed in follows the rest: bill 1,450 to give back, 1,500 cash typed -> the next line becomes "we get 50 by Paytm".
window.ttPay = function (box, changed) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const p2 = n => Math.round(n * 100) / 100, rs = n => '₹' + Math.abs(p2(n)).toLocaleString('en-IN');
  const num = l => Number(l.input.value.replace(/[,₹\s]/g, '')) || 0, signed = l => (l.way.value === '1' ? 1 : -1) * num(l);
  const rows = el('div', 'pl-rows'), foot = el('div', 'pl-foot'), add = el('button', 'btn btn-sm pl-add', '+ Add payment'), quick = el('span', 'pl-quick'), sum = el('p', 'pl-sum'); sum.setAttribute('role', 'status'); add.type = 'button';
  foot.append(add, quick); box.classList.add('pl'); box.append(rows, foot, sum);
  let lines = [], bill = null;   // > 0: the customer pays us, < 0: we give back, null: not known

  function pair(name, a, b, label) {   // two buttons and the hidden value that is sent
    const g = el('span', 'pl-pair'), h = el('input'); h.type = 'hidden'; h.name = name; g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
    const bs = [a, b].map(([v, t]) => { const x = el('button', '', t); x.type = 'button'; x.dataset.v = v; g.append(x); return x; }); g.append(h);
    const set = v => { h.value = v; bs.forEach(x => { x.classList.toggle('on', x.dataset.v === v); x.setAttribute('aria-pressed', x.dataset.v === v); }); };
    return { g, set, bs, get value() { return h.value; } };
  }
  function line(way, amount, mode) {
    const row = el('div', 'pl-row'), l = { row, typed: false };
    l.way = pair('payWay', ['0', 'We give'], ['1', 'We get'], 'Money out or in'); l.mode = pair('payMode', ['cash', 'Cash'], ['paytm', 'Paytm'], 'Paid by'); l.way.set(way); l.mode.set(mode);
    l.input = el('input', 'field num pl-amt'); l.input.name = 'payAmount'; l.input.inputMode = 'decimal'; l.input.autocomplete = 'off'; l.input.placeholder = '₹'; l.input.setAttribute('aria-label', 'Amount in rupees'); l.input.value = amount;
    const x = el('button', 'pl-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Remove this payment');
    // emptied to type a new amount: it is not filled again until the box is left
    l.input.addEventListener('input', () => { l.typed = l.input.value.trim() !== ''; l.busy = true; draw(); });
    l.input.addEventListener('blur', () => { if (l.busy) { l.busy = false; if (!l.typed) draw(); } });
    l.way.bs.forEach(b => b.addEventListener('click', () => { l.way.set(b.dataset.v); l.typed = true; draw(); }));
    l.mode.bs.forEach(b => b.addEventListener('click', () => { l.mode.set(b.dataset.v); draw(); }));
    x.addEventListener('click', () => { lines = lines.filter(q => q !== l); row.remove(); draw(); });
    row.append(l.way.g, l.input, l.mode.g, x); rows.append(row); lines.push(l); return l;
  }
  const net = () => p2(lines.reduce((s, l) => s + signed(l), 0)), whole = () => Math.sign(bill) * Math.round(Math.abs(bill));
  const bad = () => lines.find(l => { const t = l.input.value.replace(/[,₹\s]/g, ''); return t && !/^\d+(\.\d+)?$/.test(t); }) || (lines.every(l => !l.input.value.trim()) ? lines[0] : null);

  function draw() {
    const free = bill === null ? null : [...lines].reverse().find(l => !l.typed && !l.busy);   // follows the rest
    if (free) {
      const rest = p2(whole() - lines.reduce((s, l) => s + (l === free ? 0 : signed(l)), 0));
      if (rest) free.way.set(rest > 0 ? '1' : '0');
      free.input.value = rest ? String(Math.abs(rest)) : lines.length > 1 ? '' : '0';
    }
    rows.classList.toggle('one', lines.length < 2);
    // No change: a round amount in cash and the difference by Paytm, with one press
    const a = num(lines[0]), near = lines.length === 1 && lines[0].mode.value === 'cash' && a > 0 ? [...new Set([Math.floor(a / 100) * 100, Math.ceil(a / 100) * 100, Math.ceil(a / 500) * 500])].filter(n => n > 0 && n !== a) : [];
    quick.replaceChildren(...(near.length ? [el('small', '', 'No change?')] : []), ...near.map(n => {
      const b = el('button', 'btn btn-sm', rs(n)); b.type = 'button'; b.title = rs(n) + ' in cash, ' + rs(n - a) + ' by Paytm';
      b.addEventListener('click', () => { const l = lines[0], out = l.way.value === '0', d = n - a; l.input.value = String(n); l.typed = true; const m = line((d > 0) === out ? '1' : '0', String(Math.abs(d)), 'paytm'); m.typed = true; draw(); }); return b;
    }));
    const n = net(), d = bill === null ? 0 : p2(whole() - n), wrong = bad();
    sum.className = 'pl-sum' + (wrong ? ' bad' : bill === null || !d ? ' ok' : ' warn');
    sum.textContent = wrong ? (lines.every(l => !l.input.value.trim()) ? 'Write the amount.' : 'Please write the amount as a number.')
      : (n > 0 ? 'Customer pays ' + rs(n) : n < 0 ? 'You give back ' + rs(n) : 'No money changes hands') + (lines.length > 1 && n ? ' in all' : '')
      + (bill === null ? '.' : !d ? '. Same as the bill.' : '. The bill says ' + (whole() > 0 ? 'customer pays ' + rs(whole()) : whole() < 0 ? 'give back ' + rs(whole()) : 'nothing to settle') + ': ' + (whole() && d > 0 === whole() > 0 ? rs(d) + ' less.' : rs(d) + ' more.'));
    if (changed) changed();
  }
  add.addEventListener('click', () => { const last = lines[lines.length - 1], l = line(last ? last.way.value : '0', '', last && last.mode.value === 'cash' ? 'paytm' : 'cash'); draw(); l.input.focus(); l.input.select(); });
  line('0', '', 'cash');
  return {
    setBill(n) { bill = n; draw(); }, net, valid: () => !bad(), focusBad() { const l = bad(); if (l) l.input.focus(); },
    say: () => lines.filter(l => num(l)).map(l => (l.way.value === '1' ? 'Customer ' + (l.mode.value === 'cash' ? 'gives ' : 'sends ') : 'You ' + (l.mode.value === 'cash' ? 'give ' : 'send ')) + rs(num(l)) + (l.mode.value === 'cash' ? ' in cash' : ' by Paytm')),
  };
};
