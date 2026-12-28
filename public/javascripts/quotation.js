// New quotation / change a quotation. Saving: routes/quotationRoutes.js. Units and sums: quote-calc.js.
(function () {
  const form = document.getElementById('qForm'); if (!form) return;
  const D = JSON.parse(document.getElementById('qData').textContent), Q = window.TTQuote, $ = id => document.getElementById(id), F = form.elements;
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  const num = v => Number(String(v).replace(/[,₹\s]/g, '')) || 0;
  const q = D.q || { items: [], gstNo: true };
  let dirty = false;

  // ---- items ----
  const known = new Map(D.known.map(k => [k.name.toLowerCase(), k]));
  D.known.forEach(k => { const o = el('option'); o.value = k.name; $('qKnown').append(o); });
  const rows = [];
  function input(label, cls, set) { const i = Object.assign(el('input', 'field'), set), l = el('label', 'q-c ' + cls, el('span', '', label), i); return [l, i]; }
  function addRow(it, focus) {
    const r = {}, box = el('div', 'q-item'); let l1, l2, l3, l4;
    [l1, r.name] = input('Item', 'c-name', { maxLength: 90 }); r.name.setAttribute('list', 'qKnown');
    [l2, r.detail] = input('Size or detail', 'c-detail', { maxLength: 90 });
    [l3, r.qty] = input('Quantity', 'c-qty', { inputMode: 'decimal', maxLength: 12 });
    [l4, r.rate] = input('Rate ₹', 'c-rate', { inputMode: 'decimal', maxLength: 14 });
    r.unit = el('select', 'field'); Q.GROUPS.forEach(([t, keys]) => { const g = el('optgroup'); g.label = t; keys.forEach(k => { const o = el('option', '', Q.UNITS[k].t); o.value = k; g.append(o); }); r.unit.append(g); });
    r.am = el('output', 'q-am');
    const cut = el('button', 'icon-btn', Object.assign(el('i', 'fa-solid fa-xmark'), { ariaHidden: 'true' })); cut.type = 'button'; cut.title = 'Take this line out'; cut.setAttribute('aria-label', 'Take this line out');
    // size of one piece, only for rates by sq ft
    r.a = Object.assign(el('input', 'field'), { inputMode: 'decimal', maxLength: 8, ariaLabel: 'Length of one piece in feet' });
    r.b = Object.assign(el('input', 'field'), { inputMode: 'decimal', maxLength: 8, ariaLabel: 'Width of one piece' });
    r.inch = el('select', 'field'); r.inch.setAttribute('aria-label', 'Feet or inch'); ['ft', 'inch'].forEach(t => r.inch.append(el('option', '', t)));
    r.tell = el('b'); r.size = el('div', 'q-size', el('span', '', 'Size of one piece'), r.a, el('span', '', 'ft ×'), r.b, r.inch, r.tell);
    box.append(l1, l2, l3, l4, el('label', 'q-c c-unit', el('span', '', 'Per'), r.unit), r.am, cut, r.size); r.box = box;
    const fill = x => { r.detail.value = x.detail || ''; r.rate.value = x.rate || ''; r.unit.value = x.unit || r.unit.value || 'pd'; r.a.value = x.a || ''; r.b.value = x.b || ''; r.inch.value = x.inch ? 'inch' : 'ft'; };
    const last = rows[rows.length - 1]; r.unit.value = last ? last.unit.value : 'pd';
    if (it) { r.name.value = it.name; r.qty.value = it.qty || ''; fill(it); }
    // a known item was chosen: its last rate comes by itself, nothing already typed is changed
    r.name.addEventListener('change', () => { const k = known.get(r.name.value.trim().toLowerCase()); if (k && !r.rate.value && !r.detail.value) { fill(k); count(); } });
    cut.addEventListener('click', () => { const i = rows.indexOf(r); rows.splice(i, 1); box.remove(); if (!rows.length) addRow(); (rows[Math.min(i, rows.length - 1)].name).focus(); dirty = true; count(); });
    rows.push(r); $('qItems').append(box); if (focus) r.name.focus();
  }
  const read = r => ({ name: r.name.value.trim(), detail: r.detail.value.trim(), qty: r.qty.value.trim(), rate: r.rate.value.trim(), unit: r.unit.value, a: Q.UNITS[r.unit.value].piece ? r.a.value.trim() : '', b: Q.UNITS[r.unit.value].piece ? r.b.value.trim() : '', inch: r.inch.value === 'inch' });
  function count() {
    const lines = rows.map(r => {
      const x = read(r), l = Q.line(Object.assign({}, x, { qty: num(x.qty), rate: num(x.rate), a: num(x.a), b: num(x.b) }));
      r.size.hidden = !Q.UNITS[x.unit].piece;
      r.tell.textContent = l.note && l.rate ? '= ' + Q.inr(l.rate) + ' per ' + l.unit.t : '';
      r.am.textContent = l.amount ? Q.inr(l.amount) : '';
      return l;
    });
    const t = Q.totals(lines), gst = F.amounts.checked && F.gst.checked;
    $('qTotal').replaceChildren(...t.flatMap(x => [el('b', '', x.label + ': ' + Q.inr(x.sum)), x.per === 'day' ? ' (30 days: ' + Q.inr(Q.r2(x.sum * 30)) + ')' : '', gst ? ' with GST ' + Q.inr(x.all) : '', el('br')]));
    if (t.length && !F.amounts.checked) $('qTotal').append(el('small', '', 'Only for you. The paper shows the rates only.'));
    $('qGst').hidden = !F.amounts.checked;
    const d = num(F.deposit.value); $('qWords').textContent = d > 0 ? 'Rupees ' + Q.words(d) + ' only' : '';
  }

  // ---- terms: the ticks, and own lines ----
  const terms = D.terms.map(t => {
    const parts = t.t.split('#'), c = el('input'); c.type = 'checkbox'; let n = null;
    const words = el('span', '', parts[0]);
    if (parts.length > 1) { n = Object.assign(el('input', 'field'), { inputMode: 'numeric', maxLength: 4, value: t.n, ariaLabel: 'Number of days' }); words.append(n, parts[1]); n.addEventListener('input', () => { c.checked = true; }); }
    $('qTerms').append(el('label', 'q-tick', c, words));
    return { t, c, n, line: () => (n ? parts.join(String(num(n.value))) : t.t), is: l => { if (!n) return l === t.t; if (!l.startsWith(parts[0]) || !l.endsWith(parts[1])) return false; const v = l.slice(parts[0].length, l.length - parts[1].length); if (!/^\d+$/.test(v)) return false; n.value = v; return true; } };
  });
  const own = [];
  if (D.q) (q.terms || []).forEach(l => { const m = terms.find(t => !t.c.checked && t.is(l)); if (m) m.c.checked = true; else own.push(l); });
  else terms.forEach(t => { t.c.checked = !!t.t.on; });
  F.own.value = own.join('\n');
  // "The security is separate from the rent" ticks itself when a security is written
  const sec = terms.find(t => t.t.security); let secByHand = !!D.q; sec.c.addEventListener('change', () => { secByHand = true; });
  const secTick = () => { if (!secByHand) sec.c.checked = !!(num(F.deposit.value) || F.cheque.value.trim()); };

  // ---- fill the page ----
  ['name', 'phone', 'address', 'subject', 'cheque'].forEach(k => { F[k].value = q[k] || ''; });
  F.date.value = q.date || D.today; F.deposit.value = q.deposit ? Q.plain(q.deposit) : ''; F.amounts.checked = !!q.amounts; F.gst.checked = !!q.gst; F.gstNo.checked = q.gstNo !== false;
  if (q.items.length) q.items.forEach(i => addRow(i)); else { addRow(); addRow(); addRow(); }
  count();
  $('qAdd').addEventListener('click', () => addRow(null, true));
  form.addEventListener('input', () => { dirty = true; secTick(); count(); $('qErr').textContent = ''; });
  form.addEventListener('change', count);
  F.deposit.addEventListener('blur', () => { const d = num(F.deposit.value); if (d > 0) F.deposit.value = Q.plain(d); });
  form.addEventListener('keydown', e => {   // Enter goes to the next box, it does not save half a quotation
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox') return;
    e.preventDefault(); if (e.target === F.name && !$('qDrop').hidden) return;
    const all = [...form.querySelectorAll('input,select,textarea,#qAdd,#qSave')].filter(x => x.getClientRects().length); const n = all[all.indexOf(e.target) + 1]; if (n) n.focus();
  });
  addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---- saved customers while the name (or mobile) is typed ----
  const drop = $('qDrop'); let turn = 0, timer;
  const shut = () => { turn++; clearTimeout(timer); drop.hidden = true; drop.replaceChildren(); };
  F.name.addEventListener('input', () => {
    clearTimeout(timer); const t = F.name.value.trim(), me = ++turn; if (t.length < 3) return shut();
    timer = setTimeout(async () => {
      try {
        const r = await fetch('/people/find?q=' + encodeURIComponent(t), { headers: { Accept: 'application/json' } }), j = await r.json(); if (me !== turn || !r.ok) return;
        drop.replaceChildren(...j.people.slice(0, 6).map(p => {
          const b = el('button', '', el('b', '', p.names[0] || p.phone), el('small', '', [p.phone, p.addresses[0]].filter(Boolean).join(' · '))); b.type = 'button';
          b.addEventListener('click', e => { e.preventDefault(); F.name.value = p.names[0] || ''; const d = String(p.phone).replace(/\D/g, '').slice(-10); F.phone.value = /^[6-9]\d{9}$/.test(d) ? d : ''; F.address.value = p.addresses[0] || ''; dirty = true; shut(); F.subject.focus(); });
          return b;
        }));
        drop.hidden = !drop.children.length;
      } catch (e) { /* only a help: the name can still be typed */ }
    }, 250);
  });
  F.name.addEventListener('keydown', e => {
    if (e.key === 'Escape') shut();
    if (e.key === 'ArrowDown' && !drop.hidden) { e.preventDefault(); drop.firstChild.focus(); }
    if (e.key === 'Enter') { shut(); }
  });
  drop.addEventListener('keydown', e => { const n = e.key === 'ArrowDown' ? 'nextSibling' : e.key === 'ArrowUp' ? 'previousSibling' : ''; if (e.key === 'Escape') { shut(); F.name.focus(); } if (n) { e.preventDefault(); (document.activeElement[n] || F.name).focus(); } });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.q-name')) shut(); });
  F.phone.addEventListener('focus', shut);

  // ---- saving ----
  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body || {}) }).catch(() => { throw new Error('No internet. Nothing is lost, please press Save again.'); });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('You were logged out. Log in again in a new tab, then press Save here.');
    if (!r.ok) throw new Error(j.error || 'It was not saved. Please try again.');
    return j;
  }
  const save = $('qSave');
  form.addEventListener('submit', async e => {
    e.preventDefault(); if (save.disabled) return;
    const badDays = terms.find(t => t.c.checked && t.n && !(num(t.n.value) > 0));
    if (badDays) { $('qErr').textContent = 'Please write the number of days in the terms.'; badDays.n.focus(); return; }
    save.disabled = true; $('qErr').textContent = '';
    try {
      const j = await post('/quotations' + (D.id ? '/' + D.id : ''), {
        key: D.key, name: F.name.value, phone: F.phone.value, date: F.date.value, address: F.address.value, subject: F.subject.value, items: rows.map(read), amounts: F.amounts.checked, gst: F.gst.checked,
        deposit: F.deposit.value, cheque: F.cheque.value, gstNo: F.gstNo.checked, terms: terms.filter(t => t.c.checked).map(t => t.line()).concat(F.own.value.split('\n'))
      });
      dirty = false; location.href = '/print/' + j.id;
    } catch (x) { $('qErr').textContent = x.message; save.disabled = false; }
  });
  addEventListener('pageshow', () => { save.disabled = false; });
  const del = $('qDelete');
  if (del) del.addEventListener('click', async () => {
    if (!confirm('Delete quotation ' + D.no + '?')) return;
    try { await post('/quotations/' + D.id + '/delete'); dirty = false; location.href = '/quotations?deleted=' + D.id; } catch (x) { $('qErr').textContent = x.message; }
  });
})();
