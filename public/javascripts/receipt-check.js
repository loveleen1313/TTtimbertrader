// Material on a receipt must be complete before it is saved: an item without a quantity or a rate,
// or a farma / scaffolding without its size, used to be left out of the receipt without a word.
// The same rules run on the page (red boxes, nothing typed is lost) and on the server (routes/index.js, before anything is saved).
(function (root) {
  const S = v => String(v == null ? '' : v).trim();
  const plain = n => S(n).replace(/\s*\(\s*-?\d+(\.\d+)?\s*in\s*stock\s*\)/i, '');
  const more = v => S(v) !== '' && Number(v) > 0;

  // get(name) → every value typed under that name, in order. Returns [{ name, i, text }], empty when all is fine.
  function problems(get) {
    const out = [], bad = (name, i, text) => out.push({ name, i, text });
    const at = (name, i) => S(get(name)[i]), rows = (...names) => Math.max(...names.map(n => get(n).length));

    const evening = S(get('eveningTime')[0]) === 'yes';   // then the receipt's own time is used
    for (let i = 0; i < rows('item[]', 'quantity[]'); i++) {
      const item = plain(at('item[]', i)), qty = at('quantity[]', i), rate = at('rent[]', i);
      if (!item) { if (qty) bad('item[]', i, 'Please write which item, or delete this line.'); continue; }   // an empty line is simply not saved
      if (!(parseInt(qty, 10) > 0)) bad('quantity[]', i, (parseFloat(qty) > 0 ? 'Please write a full number, like 1: ' : 'Please write how many: ') + item);
      if (!Number.isFinite(parseFloat(rate))) bad('rent[]', i, 'Please write the rate (0 if free): ' + item);
      if (!evening && !at('datetime[]', i)) bad('datetime[]', i, 'Please write the date: ' + item);
    }

    // One farma without a size stops all of them from being saved, so an empty block counts too
    const nF = rows('length1[]', 'length2[]'), typed = i => ['length1[]', 'length2[]', 'quantityfarma[]', 'ratefarma[]'].some(n => at(n, i));
    if ([...Array(nF).keys()].some(typed)) for (let i = 0; i < nF; i++) {
      const who = nF > 1 ? 'Farma ' + (i + 1) : 'Farma';
      if (!typed(i)) { bad('length1[]', i, who + ' is empty: write its size, or delete that row.'); continue; }
      ['length1[]', 'length2[]'].forEach(n => { if (!at(n, i)) bad(n, i, 'Please write the size: ' + who); });
      if (!more(at('quantityfarma[]', i))) bad('quantityfarma[]', i, 'Please write how many sets: ' + who);
      if (at('ratefarma[]', i) === '' || !(Number(at('ratefarma[]', i)) >= 0)) bad('ratefarma[]', i, 'Please write the rate (0 if free): ' + who);
    }

    const nS = rows('length[]', 'height[]'), sized = i => at('length[]', i) || at('height[]', i);
    if ([...Array(nS).keys()].some(sized)) for (let i = 0; i < nS; i++) {
      const who = nS > 1 ? 'Scaffolding ' + (i + 1) : 'Scaffolding';
      if (!sized(i)) { bad('length[]', i, who + ' is empty: write its size, or delete that row.'); continue; }
      if (!more(at('length[]', i))) bad('length[]', i, 'Please write the length as a number: ' + who);
      if (!more(at('height[]', i))) bad('height[]', i, 'Please write the height as a number: ' + who);
      if (!more(at('quantityscaffolding[]', i))) bad('quantityscaffolding[]', i, 'Please write how many: ' + who);
    }
    return out;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { problems, ofBody: body => problems(n => { const v = body[n]; return v === undefined ? [] : Array.isArray(v) ? v : [v]; }) };
    return;
  }

  const first = document.querySelector('form [name="item[]"]'), form = first && first.form;
  if (!form) return;
  const all = name => [...form.querySelectorAll('[name="' + name + '"]')];
  const value = x => (x.type === 'checkbox' || x.type === 'radio') && !x.checked ? '' : x.value;
  const find = () => problems(name => all(name).filter(x => !x.disabled).map(value)).map(p => Object.assign(p, { box: all(p.name).filter(x => !x.disabled)[p.i] }));
  const list = document.createElement('div'); list.id = 'receiptCheck'; list.setAttribute('role', 'alert'); list.hidden = true;
  const button = form.querySelector('input[type="submit"], #submitButton'); if (button) button.before(list); else form.append(list);

  let shown = false;
  function mark(now) {
    form.querySelectorAll('.rc-text').forEach(x => x.remove());
    form.querySelectorAll('.rc-bad').forEach(x => { x.classList.remove('rc-bad'); x.removeAttribute('aria-invalid'); });
    now.forEach(p => {
      if (!p.box) return;
      p.box.classList.add('rc-bad'); p.box.setAttribute('aria-invalid', 'true');
      const t = document.createElement('small'); t.className = 'rc-text'; t.textContent = p.text; p.box.parentElement.append(t);
    });
    list.replaceChildren(); list.hidden = !now.length; shown = !!now.length;
    if (!now.length) return;
    const h = document.createElement('b'), u = document.createElement('ul'); h.textContent = 'Not saved yet';
    now.forEach(p => { const li = document.createElement('li'); li.textContent = p.text; u.append(li); });
    list.append(h, u);
  }
  // Red goes away as soon as the box is filled, or its line deleted
  let timer = null; const again = () => { if (!shown) return; clearTimeout(timer); timer = setTimeout(() => mark(find()), 200); };
  form.addEventListener('input', again); form.addEventListener('change', again); form.addEventListener('click', again);

  document.addEventListener('submit', e => {
    if (e.target !== form) return;
    const now = find(); mark(now); if (!now.length) return;
    e.preventDefault(); e.stopImmediatePropagation();   // before the low advance question, and before the page switches its button off
    const go = now.map(p => p.box).find(x => x && x.getClientRects().length);
    if (go) { go.scrollIntoView({ block: 'center' }); go.focus({ preventScroll: true }); } else list.scrollIntoView({ block: 'center' });
  }, true);
})(this);
