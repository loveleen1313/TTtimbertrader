// New receipt page: warns when the advance is lower than what this customer gave before.
// Compared with every past receipt whose material is all in the new receipt too:
//   3 farma for ₹6,000 before  →  3 farma (or more) now should also bring ₹6,000.
//   Taking less than last time →  the old advance is reduced in the same measure.
// It only warns; the receipt can always be saved. The past comes from GET /people/past (routes/peopleSearch.js).
(function () {
  const form = document.getElementById('myForm'), box = document.getElementById('lowAdvance'), phone = document.getElementById('inputPhone');
  if (!form || !box || !phone) return;
  const LOW = 0.8;   // under 80% of the old advance: red, and Submit asks once
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const rs = n => '₹' + Math.round(n).toLocaleString('en-IN');
  const day = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');   // dates are India time stored as UTC
  const all = name => [...form.querySelectorAll('[name="' + name + '"]')].map(x => x.value.trim());
  const num = v => parseFloat(String(v).replace(/[,\s]/g, '')) || 0;
  const what = m => m.slice(0, 3).map(x => x.text).join(', ') + (m.length > 3 ? ' +' + (m.length - 3) + ' more' : '');

  let past = null, client = null, asked = '', turn = 0, timer = null, allowed = false;

  function material() {   // the same keys as materialOf() on the server
    const m = new Map(), add = (k, q) => { if (k && q > 0) m.set(k, (m.get(k) || 0) + q); };
    const qty = all('quantity[]');
    all('item[]').forEach((n, i) => add(n.replace(/\s*\(\s*-?\d+(\.\d+)?\s*in\s*stock\s*\)/i, '').toUpperCase().replace(/[^A-Z0-9]/g, ''), parseInt(qty[i], 10)));
    const l1 = all('length1[]'), l2 = all('length2[]');
    if (l1.every(Boolean) && l2.every(Boolean)) all('quantityfarma[]').forEach(q => add('#farma', num(q)));   // saved only when the sizes are filled
    const h = all('height[]'), n = all('quantityscaffolding[]');
    all('length[]').forEach((l, i) => add('#scaffolding', num(l) * num(h[i]) * (num(n[i]) || 1)));
    return m;
  }

  // The highest advance they gave for this material
  function best(now) {
    let top = null;
    past.given.forEach(g => {
      if (!g.material.length || !g.material.every(x => now.has(x.key))) return;
      const part = Math.min(1, ...g.material.map(x => now.get(x.key) / x.qty));
      const amount = part === 1 ? g.amount : Math.floor(g.amount * part / 100) * 100;
      if (amount > 0 && (!top || amount > top.amount)) top = { amount, part, g };
    });
    return top;
  }
  function check() {
    const typed = all('AdvanceAmount[]'), advance = typed.reduce((s, v) => s + num(v), 0), top = past && past.record ? best(material()) : null;
    const less = top ? top.amount - advance : 0;
    return { top, advance, empty: !typed.some(Boolean), less, low: !!top && advance < top.amount * LOW };
  }
  const who = () => past.name || 'This customer';
  function reason(top) {
    const p = el('p'), a = el('a', '', top.g.no || 'receipt'); a.href = '/return/' + top.g.id; a.target = '_blank'; a.rel = 'noopener';
    p.append(who() + ' gave ', el('b', '', rs(top.g.amount)), ' for ' + what(top.g.material) + ' on ' + day(top.g.date) + ' (', a, ').');
    if (top.part < 1) p.append(' This time it is less material, so about ' + rs(top.amount) + '.');
    return p;
  }

  function draw() {
    if (!past || !past.record) { box.hidden = true; box.replaceChildren(); return; }
    const c = check(), r = past.record, out = [];
    if (c.top) {
      box.className = c.empty ? 'ask' : c.low ? 'low' : c.less > 0 ? 'near' : 'ok';
      out.push(el('strong', '', c.empty ? 'Take ' + rs(c.top.amount) + ' advance or more' : c.low ? 'Low advance: ' + rs(c.less) + ' less than before' : c.less > 0 ? rs(c.less) + ' less than before' : 'Advance is as good as before'), reason(c.top));
    } else {
      box.className = 'info';
      out.push(el('strong', '', 'Past advance of ' + who()));
      out.push(el('p', '', 'Highest ' + rs(r.top.amount) + ', last ' + rs(r.last.amount) + ' on ' + day(r.last.date) + (r.usualOf > 2 ? ', usual ' + rs(r.usual) : '') + '. For other material, so there is no warning.'));
    }
    if (r.short) out.push(el('p', 'short', 'Their advance fell short ' + r.short + ' of ' + r.closed + (r.closed === 1 ? ' time' : ' times') + ', by up to ' + rs(r.shortMost) + '.'));
    box.replaceChildren(...out); box.hidden = false;
  }

  async function load() {
    const d = phone.value.replace(/\D/g, '').slice(-10), q = /^[6-9]\d{9}$/.test(d) ? 'phone=' + d : client ? 'client=' + client : '';
    if (q === asked) return;
    asked = q; past = null; allowed = false; const me = ++turn; draw();
    if (!q) return;
    try {
      const res = await fetch('/people/past?' + q, { credentials: 'same-origin', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } });
      const got = res.ok ? await res.json() : null;
      if (me === turn) { past = got; if (!got) asked = ''; draw(); }
    } catch (e) { if (me === turn) asked = ''; }   // no internet: the page works as before, without the warning
  }
  document.addEventListener('client-picked', e => { client = e.detail.id; load(); });
  const later = () => { allowed = false; clearTimeout(timer); timer = setTimeout(() => { load(); draw(); }, 250); };
  form.addEventListener('input', later); form.addEventListener('change', later);
  form.addEventListener('click', () => setTimeout(later));   // rows added or deleted, item picked from the list
  addEventListener('pageshow', later);

  // Submit asks once when the advance is low
  const ask = el('dialog'); ask.id = 'lowAdvanceAsk'; ask.setAttribute('aria-labelledby', 'lowAdvanceTitle'); document.body.append(ask);
  document.addEventListener('submit', e => {
    if (e.target !== form || allowed) return;
    const c = check(); if (!c.low) return;
    e.preventDefault(); e.stopImmediatePropagation();   // the page's own handler would switch the button off
    const t = el('h2', '', c.advance ? 'Advance is low' : 'No advance is written'); t.id = 'lowAdvanceTitle';
    const row = el('div', 'la-two'), side = (a, b, cls) => { const x = el('div', cls); x.append(el('span', '', a), el('b', '', b)); return x; };
    row.append(side('You are taking', rs(c.advance), 'now'), side(c.top.part < 1 ? 'Should be about' : 'Gave before', rs(c.top.amount), ''));
    const go = el('div', 'la-go'), backB = el('button', 'main', 'Change advance'), saveB = el('button', '', 'Save anyway'); backB.type = saveB.type = 'button'; backB.autofocus = true; go.append(backB, saveB);
    backB.addEventListener('click', () => { ask.close(); const i = form.querySelector('[name="AdvanceAmount[]"]'); i.scrollIntoView({ block: 'center' }); i.focus(); });
    saveB.addEventListener('click', () => { allowed = true; ask.close(); form.requestSubmit(document.getElementById('submitButton')); });
    ask.replaceChildren(t, row, reason(c.top), go); ask.showModal();
  }, true);
})();
