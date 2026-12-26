// New receipt page: address in 3 boxes. They write one line into the hidden #inputAddress, which is what gets saved.
(function () {
  const wrap = document.getElementById('addrWrap'), one = document.getElementById('inputAddress'), A = window.TTAreas;
  if (!wrap || !one || !A) return;
  const $ = id => document.getElementById(id), box = { house: $('addrHouse'), area: $('addrArea'), near: $('addrNear') };
  const drop = $('addrDrop'), note = $('addrNote'), was = $('addrWas'), name = $('inputusername'), oldLine = $('addrOld'), client = $('addrClient');
  let more = [], asked = false, at = -1;

  const parts = () => ({ house: box.house.value, near: box.near.value, area: box.area.value });
  const say = t => { note.textContent = t || ''; note.hidden = !t; };
  let start = '';                                                       // the boxes as the page filled them
  const now = () => Object.values(parts()).map(A.key).join('|');
  // Boxes not changed: the old address line is saved as it is
  const write = () => { one.value = oldLine.value && now() === start ? oldLine.value : A.line(parts()); };
  function fill(p, old, id) {
    box.house.value = p.house || ''; box.near.value = p.near || ''; box.area.value = p.area || '';
    start = now(); oldLine.value = old || ''; client.value = id || ''; one.value = line = old || ''; asked = false; say('');
    was.hidden = !old || empty(old) || A.key(A.line(p)) === A.key(old);
    was.textContent = was.hidden ? '' : 'Old address: ' + old;
  }
  const empty = t => /^(0+|NIL|NA|N\/A|NO|[-.\s]*)$/i.test(String(t || '').trim());

  // "1 box" / "3 boxes": the same address, written the other way
  const single = () => wrap.classList.contains('one');
  let line = '';                                                        // the line when "1 box" was pressed
  function show(oneBox) {
    if (oneBox === single()) return;
    if (oneBox) line = one.value;
    else if (one.value !== line) { const p = one.value.trim() === oldLine.value.trim() && !empty(one.value) ? A.split(oldLine.value) : empty(one.value) ? {} : A.split(one.value); box.house.value = p.house || ''; box.near.value = p.near || ''; box.area.value = p.area || ''; write(); }
    wrap.classList.toggle('one', oneBox);
    Object.values(box).forEach(b => { b.disabled = oneBox; });           // not sent when the address is in 1 box
    say(''); close();
    (oneBox ? one : box.house).focus();
  }
  wrap.querySelectorAll('[data-adr]').forEach(b => b.addEventListener('click', () => show(b.dataset.adr === '1')));
  one.addEventListener('input', () => say(''));

  // A customer picked from the list: the parts if we have them, else the old line split into the boxes
  document.addEventListener('client-picked', e => {
    const c = e.detail.client;
    if (!c) return;
    const old = c.address || '', p = c.addr && (c.addr.house || c.addr.near || c.addr.area) ? c.addr : empty(old) ? {} : A.split(old);
    fill(p, old, c._id);
    if (!single() && !empty(old) && !p.area) say('Please pick the area. It will be remembered.');
  });
  name && name.addEventListener('input', () => { if (!name.value.trim()) fill({}); });

  // Area list
  function close() { drop.hidden = true; drop.innerHTML = ''; at = -1; box.area.setAttribute('aria-expanded', 'false'); }
  function pick(t) { box.area.value = t; write(); close(); say(''); }
  function open() {
    const l = A.suggest(box.area.value, more);
    close();
    if (!l.length || (l.length === 1 && l[0] === box.area.value)) return;
    l.forEach(t => { const d = document.createElement('div'); d.textContent = t; d.setAttribute('role', 'option'); d.addEventListener('pointerdown', e => e.preventDefault()); d.addEventListener('click', () => { pick(t); box.near.focus(); }); drop.appendChild(d); });
    drop.hidden = false; box.area.setAttribute('aria-expanded', 'true');
  }
  const mark = n => { const l = [...drop.children]; at = (n + l.length) % l.length; l.forEach((d, i) => d.classList.toggle('on', i === at)); };
  box.area.addEventListener('input', () => { write(); open(); });
  box.area.addEventListener('keydown', e => {
    if (drop.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); mark(at + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); mark(at < 0 ? -1 : at - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); pick(drop.children[Math.max(at, 0)].textContent); box.near.focus(); }
    else if (e.key === 'Escape') close();
  });
  box.area.addEventListener('blur', () => { close(); if (box.area.value.trim()) { box.area.value = A.area(box.area.value, more); write(); } });
  [box.house, box.near].forEach(b => b.addEventListener('input', () => { write(); say(''); }));

  // Asked once before saving; a second press of Submit saves it as it is
  one.form.addEventListener('submit', e => {
    if (single()) {
      if (!one.value.trim() && !asked) {
        asked = true;
        e.preventDefault(); e.stopImmediatePropagation();
        say('Address is empty. Write it so the driver can find the site, or press Submit again to save like this.');
        one.focus({ preventScroll: true }); wrap.scrollIntoView({ block: 'center' });
        return;
      }
      if (!one.value.trim()) one.value = oldLine.value || 'NIL';
      return;
    }
    if (box.area.value.trim()) { box.area.value = A.area(box.area.value, more); write(); }
    const p = parts(), t = k => p[k].trim();
    if (!asked) {
      const place = !t('house') && !t('near');
      if (place || !t('area')) {
        asked = true;
        e.preventDefault(); e.stopImmediatePropagation();
        say((place ? 'No house number. Write a nearby place' + (t('area') ? '' : ' and the area') + ' so the driver can find the site' : 'Area is empty. Please pick the area') + ', or press Submit again to save like this.');
        const b = place ? (t('area') ? box.near : box.house) : box.area;
        b.focus({ preventScroll: true }); wrap.scrollIntoView({ block: 'center' });
        return;
      }
    }
    if (!one.value.trim()) one.value = oldLine.value || 'NIL';   // the client record needs some address
  }, true);

  fill({});
  fetch('/address-areas').then(r => (r.ok ? r.json() : [])).then(l => { more = l; }).catch(() => {});
})();
