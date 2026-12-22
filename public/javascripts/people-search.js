// Search box in the top bar: name, phone, address or TT number -> the person, their running
// receipts, and the closed ones on the second tab. Results come from routes/peopleSearch.js.
(function () {
  const box = document.getElementById('tts'), input = document.getElementById('ttsInput'), openBtn = document.getElementById('ttsOpen');
  if (!box || !input) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const link = (cls, text, href) => { const a = el('a', cls, text); a.href = href; return a; };
  const rs = n => '₹' + Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-IN');
  const day = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'No date');   // dates are India time stored as UTC
  const small = () => matchMedia('(max-width: 768px)').matches;

  const panel = el('div', 'tts-panel'); panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Search results');
  const list = el('div', 'tts-list'), body = el('div', 'tts-body'); panel.append(list, body); document.body.append(panel);

  let people = [], picked = -1, turn = 0, person = 0, timer = null, lastQ = null, hitNo = '';

  function place() {
    const r = box.getBoundingClientRect(), phone = small();
    const top = (phone ? box.parentElement.getBoundingClientRect().bottom : r.bottom + 10);
    const left = phone ? 0 : Math.max(10, Math.min(r.left, innerWidth - 740));
    panel.style.top = top + 'px'; panel.style.left = left + 'px';
    panel.style.width = (phone ? innerWidth : Math.min(940, innerWidth - left - 10)) + 'px';
    panel.style.maxHeight = (innerHeight - top - (phone ? 0 : 14)) + 'px';
  }
  function show() { place(); panel.hidden = false; }
  function close(leave) {
    turn++; person++; clearTimeout(timer); panel.hidden = true; box.classList.remove('open');
    if (leave) input.blur();
  }
  function message(text, bad) { list.replaceChildren(el('div', 'tts-msg' + (bad ? ' bad' : ''), text)); body.replaceChildren(); panel.className = 'tts-panel single'; show(); }

  async function ask(url) {
    let r;
    try { r = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } }); }
    catch (e) { throw new Error('No internet. Please try again.'); }
    if (r.status === 401) throw new Error('You were logged out. Please log in again.');
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) throw new Error((d && d.error) || 'Search did not work. Please try again.');
    return d;
  }

  async function find() {
    const q = input.value.replace(/\s+/g, ' ').trim();
    if (q.length < 2) { lastQ = null; close(); if (small() && document.activeElement === input) box.classList.add('open'); return; }
    if (q === lastQ && !panel.hidden) return;
    const me = ++turn; person++; lastQ = q;
    if (panel.hidden) message('Searching…');
    try {
      const d = await ask('/people/find?q=' + encodeURIComponent(q));
      if (me !== turn) return;          // something newer was typed
      people = d.people; picked = -1;
      if (!people.length) return message('Nobody found for “' + q + '”.');
      list.replaceChildren(...people.map((p, i) => {
        const b = el('button', 'tts-p'); b.type = 'button';
        b.append(el('b', '', p.names.join(', ') || 'No name'), el('small', '', [p.phone, p.addresses[0]].filter(Boolean).join(' · ') + (p.addresses.length > 1 ? ' +' + (p.addresses.length - 1) + ' more' : '')));
        const n = el('span', 'tts-n'); n.append(el(p.running ? 'em' : 'span', '', p.running + ' running'), ' · ' + p.closed + ' closed'); b.append(n);
        b.addEventListener('click', () => pick(i, true));
        return b;
      }));
      if (d.more) list.append(el('p', 'tts-more', d.more + ' more people. Type more letters or the phone number.'));
      panel.className = 'tts-panel'; list.scrollTop = 0; show();
      if (!small() || people.length === 1) pick(0); else body.replaceChildren();
    } catch (e) { if (me === turn) { lastQ = null; message(e.message, true); } }
  }

  async function pick(i, focus) {
    const p = people[i]; if (!p) return;
    picked = i; hitNo = p.receipt || '';
    [...list.querySelectorAll('.tts-p')].forEach((b, k) => { b.classList.toggle('on', k === i); if (k === i) b.scrollIntoView({ block: 'nearest' }); });
    panel.classList.add('detail');
    const me = ++person;
    body.replaceChildren(el('div', 'tts-msg', 'Opening ' + (p.names[0] || 'customer') + '…')); body.scrollTop = 0;
    try { const d = await ask('/people/' + p.id); if (me === person) draw(d); }
    catch (e) { if (me === person) body.replaceChildren(back(), el('div', 'tts-msg bad', e.message)); }
  }
  function back() { const b = el('button', 'tts-back', '← All results'); b.type = 'button'; b.addEventListener('click', () => { person++; panel.classList.remove('detail'); }); return b; }

  function receipt(r, running, d) {
    const row = el('div', 'tts-r' + (r.no === hitNo ? ' hit' : ''));
    const left = el('div'); left.append(el('b', '', r.no || 'No number'));
    const more = [day(r.date)]; if (r.order) more.push('Order no ' + r.order); if (r.dropbox) more.push('In Dropbox');
    left.append(el('small', '', more.join(' · ')));
    // several sites or names on one phone: say which one this receipt is for
    const where = [d.names.length > 1 ? r.name : '', d.addresses.length > 1 ? r.address : ''].filter(Boolean).join(' · ');
    if (where) left.append(el('small', '', where));
    left.append(el('div', 'tts-items', r.items.length ? (running ? 'Still out: ' : '') + r.items.map(x => x.name + ' × ' + x.qty).join(', ') : running ? 'All material is back' : 'No items'));
    row.append(left);
    if (running) {
      const m = el('div', 'tts-m'), v = Math.round(r.remaining);
      m.append(el('b', v < 0 ? 'take' : 'left', v < 0 ? rs(v) + ' to take' : v > 0 ? rs(v) + ' advance left' : 'Settled'), el('div', '', 'Rent till today ' + rs(r.due)), el('div', '', 'Advance ' + rs(r.advance)));
      row.append(m);
    }
    const go = el('div', 'tts-go'); go.append(link('', 'Open', '/return/' + r.id), link('', 'Bill', '/print3/' + r.id)); row.append(go);
    return row;
  }

  function draw(d) {
    const who = el('div', 'tts-who'), t = el('div');
    t.append(el('h2', '', d.names.join(', ') || 'No name'), el('p', '', d.addresses.slice(0, 4).join(' | ') + (d.addresses.length > 4 ? ' | +' + (d.addresses.length - 4) + ' more' : '')));
    who.append(t);
    if (/^\d{10}$/.test(d.phone)) who.append(link('tts-tel', d.phone, 'tel:' + d.phone));
    const tabs = el('div', 'tts-tabs'); tabs.setAttribute('role', 'tablist');
    const run = el('div'), old = el('div'); run.setAttribute('role', 'tabpanel'); old.setAttribute('role', 'tabpanel');
    const tab = (text, on) => { const b = el('button', '', text); b.type = 'button'; b.setAttribute('role', 'tab'); b.addEventListener('click', on); tabs.append(b); return b; };
    const pickTab = closed => { a.setAttribute('aria-selected', String(!closed)); b.setAttribute('aria-selected', String(closed)); run.hidden = closed; old.hidden = !closed; };
    let loaded = false;
    const openOld = async () => {
      pickTab(true); if (loaded || !d.closed) return;
      loaded = true; old.replaceChildren(el('div', 'tts-msg', 'Opening closed receipts…'));
      try {
        const x = await ask('/people/' + d.id + '?closed=1');
        old.replaceChildren(...x.closed.map(r => receipt(r, false, d)));
        if (x.closed.length < d.closed) old.append(el('p', 'tts-more', 'Showing the latest ' + x.closed.length + ' of ' + d.closed + '.'));
      } catch (e) { loaded = false; old.replaceChildren(el('div', 'tts-msg bad', e.message)); }
    };
    const a = tab(d.running.length + ' running', () => pickTab(false)), b = tab(d.closed + ' closed', openOld);
    run.append(...(d.running.length ? d.running.map(r => receipt(r, true, d)) : [el('div', 'tts-msg', 'Nothing running now.')]));
    if (!d.closed) old.append(el('div', 'tts-msg', 'No closed receipts.'));
    body.replaceChildren(back(), who, tabs, run, old);
    if (d.allUrl) body.append(link('tts-all', 'Open all in the receipts list', d.allUrl));
    // a closed receipt number was typed, or nothing is running: show the closed ones straight away
    if (d.closed && (hitNo ? !d.running.some(r => r.no === hitNo) : !d.running.length)) openOld(); else pickTab(false);
  }

  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 250); });
  input.addEventListener('focus', () => { if (input.value.trim().length > 1 && panel.hidden) { lastQ = null; find(); } });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (people.length && !panel.hidden) { e.preventDefault(); pick(Math.max(0, Math.min(people.length - 1, picked + (e.key === 'ArrowDown' ? 1 : -1)))); } }
    else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); if (picked < 0 || input.value.replace(/\s+/g, ' ').trim() !== lastQ) find(); else pick(picked); }
  });
  openBtn.addEventListener('click', () => { box.classList.add('open'); input.focus(); });
  document.getElementById('ttsClose').addEventListener('click', () => { input.value = ''; lastQ = null; close(true); });
  document.addEventListener('pointerdown', e => { if ((!panel.hidden || box.classList.contains('open')) && !panel.contains(e.target) && !box.contains(e.target) && !openBtn.contains(e.target)) close(); });
  addEventListener('resize', () => { if (!panel.hidden) place(); });

  // Typing when no box is selected goes into the search. The letter itself lands in the box,
  // because the box is focused before the browser writes it.
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!panel.hidden || box.classList.contains('open')) close(true); return; }
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.repeat || !/^[\p{L}\p{N}]$/u.test(e.key)) return;
    const a = document.activeElement;
    if (a && a !== document.body && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(a.tagName) || a.closest('dialog, [role=dialog]:not(.tts-panel), [role=menu], [role=listbox]'))) return;
    if (document.querySelector('dialog[open]') || (!small() && !input.offsetParent)) return;
    if (small()) box.classList.add('open');
    input.focus(); input.select();
  });
})();
