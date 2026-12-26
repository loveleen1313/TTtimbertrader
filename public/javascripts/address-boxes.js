// New receipt page: address in 3 boxes. The old one-line box (#inputAddress) stays underneath and is what gets saved.
(function () {
  const wrap = document.getElementById('addrWrap'), one = document.getElementById('inputAddress'), A = window.TTAreas;
  if (!wrap || !one || !A) return;
  const $ = id => document.getElementById(id), box = { house: $('addrHouse'), area: $('addrArea'), near: $('addrNear') };
  const drop = $('addrDrop'), note = $('addrNote'), name = $('inputusername'), toBoxes = $('addrSplit');
  let more = [], asked = false, old = '', at = -1;

  const parts = () => ({ house: box.house.value, near: box.near.value, area: box.area.value });
  const say = t => { note.textContent = t || ''; note.hidden = !t; };
  const write = () => { one.value = A.line(parts()); };
  function mode(boxes) {
    wrap.classList.toggle('one', !boxes);
    Object.values(box).forEach(b => { b.disabled = !boxes; });
    say('');
  }
  function fill(p) { box.house.value = p.house || ''; box.near.value = p.near || ''; box.area.value = p.area || ''; }
  const empty = t => /^(0+|NIL|NA|N\/A|NO|[-.\s]*)$/i.test(String(t || '').trim());

  // A client picked from the list: the parts if we have them, else the old address in one line as it is
  document.addEventListener('client-picked', e => {
    const c = e.detail.client;
    if (!c) return;
    old = c.address || '';
    const p = c.addr;
    if (p && A.key(A.line(p)) === A.key(old)) { fill(p); mode(true); }
    else if (empty(old)) { fill({}); mode(true); }
    else { fill({}); mode(false); }
    one.value = old;
  });
  name && name.addEventListener('input', () => { if (!name.value.trim()) { old = ''; fill({}); mode(true); one.value = ''; } });
  toBoxes.addEventListener('click', () => { fill(A.split(one.value)); mode(true); write(); say('Please check the 3 boxes.'); box.house.focus(); });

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
    if (wrap.classList.contains('one')) return;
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
    if (!one.value.trim()) one.value = old || 'NIL';   // the client record needs some address
  }, true);

  mode(true);
  fetch('/address-areas').then(r => (r.ok ? r.json() : [])).then(l => { more = l; }).catch(() => {});
})();
