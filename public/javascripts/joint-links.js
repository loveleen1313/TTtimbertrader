// Receipts list. Linked receipts (one joint bill) show as one normal row with the same icons as every receipt.
// What belongs to the customer is done for all of them (bill, flag, pin, sorted); what belongs to one receipt asks which one.
// "Show" opens the separate receipts under it, the broken link icon makes them separate again. Nothing in the receipts is changed by linking.
// Not linked: a grey link icon next to the bill icon when this customer has more open receipts.
(async function () {
  let d; try { const r = await fetch('/joint/links.json'); if (!r.ok) return; d = await r.json(); } catch (e) { return; }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const day = v => new Date(v).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const copy = (from, to) => to.append(...from.cloneNode(true).childNodes);

  const rowsOf = {};   // id of the link -> its rows in this list
  document.querySelectorAll('td a[href^="/print3/"]').forEach(a => {
    const id = a.getAttribute('href').split('/')[2], on = d.linked[id], more = d.several[id], row = a.closest('tr.receipt-row');
    if (on && row) (rowsOf[on.id] = rowsOf[on.id] || []).push({ id, row });
    if (!on && !more) return;
    const k = el('a', 'joint-link' + (on ? ' on' : '')), i = el('i', 'fa-solid fa-link'), t = on ? 'Linked with ' + on.others.join(', ') : 'This customer has ' + more + ' open receipts: link them';
    k.href = '/joint/' + id; k.title = t; k.setAttribute('aria-label', t); i.style.color = on ? '#2563eb' : '#98a2b3'; k.append(i); a.after(' ', k);
  });

  // "Which receipt?"
  const win = el('dialog', 'ck jh-pick'), shut = el('button', 'ck-x', '×'), head = el('h2'), list = el('div', 'jh-list');
  shut.type = 'button'; shut.setAttribute('aria-label', 'Close'); shut.addEventListener('click', () => win.close()); win.addEventListener('click', e => { if (e.target === win) win.close(); });
  head.id = 'jhPick'; win.setAttribute('aria-labelledby', 'jhPick'); win.append(shut, head, list); document.body.append(win);
  function ask(title, parts, go, more) {
    head.textContent = title; list.replaceChildren();
    const add = (name, small, fn) => { const b = el('button', '', name); b.type = 'button'; if (small) b.append(el('small', '', small)); b.addEventListener('click', () => { win.close(); fn(); }); list.append(b); };
    parts.forEach(p => add(p.no, [day(p.date), p.items].filter(Boolean).join(' · '), () => go(p)));
    if (more) add(more[0], '', more[1]);
    win.showModal();
  }
  const open = href => { location.href = href; };

  const KEY = 'ttJointOpen', opened = new Set((() => { try { return JSON.parse(sessionStorage.getItem(KEY)) || []; } catch (e) { return []; } })());

  function linkedRow(id) {
    const g = d.groups[id], parts = g.receipts.map(r => Object.assign({}, r, rowsOf[id].find(x => x.id === r.id))).filter(p => p.row);   // oldest first
    const base = parts[0].row, tr = base.cloneNode(true), td = tr.cells;
    tr.className = 'receipt-row joint-head'; tr.removeAttribute('data-settlement'); tr.querySelectorAll('.security-amount, .rent-amount').forEach(x => x.remove());
    tr.querySelectorAll('[id]').forEach(x => x.removeAttribute('id')); tr.querySelectorAll('[onclick]').forEach(x => { if (!x.matches('.copyIcon, a[href="#"]:has(.fa-whatsapp)')) x.removeAttribute('onclick'); });
    const own = (p, sel) => p.row.querySelector(sel), press = (e, fn) => { if (e) e.addEventListener('click', ev => { ev.preventDefault(); fn(); }); };

    // 1. number, pin, sorted
    const pin = td[0].querySelector('.pin-btn'), sort = td[0].querySelector('.rl-sort-btn');
    const pinned = p => own(p, '.pin-btn').classList.contains('pinned'), flagged = p => own(p, '.flag-toggle').dataset.flag === 'on', all = (is, sel) => { const now = parts.some(is); parts.filter(p => is(p) === now).forEach(p => own(p, sel).click()); };
    press(pin, () => all(pinned, '.pin-btn'));
    press(sort, async () => { for (const p of parts) { const a = own(p, '.rl-sort-btn'); if (a) await fetch(a.href).catch(() => {}); } location.reload(); });

    // 2. numbers, dates, labels
    const show = el('a', 'jh-show'), labels = el('div'); show.href = '#'; td[1].replaceChildren();
    parts.forEach(p => { const x = el('div', 'jh-no', p.no); x.append(document.createElement('br'), day(p.date)); td[1].append(x); });
    td[1].append(show, labels);

    // 3. customer, and the transport of each receipt
    const moves = '.item-container[onclick^="openTransportModal"]', text = p => own(p, '.clientText'), ways = el('div');
    td[2].querySelectorAll('.item-container').forEach(x => x.remove());
    const said = [text(parts[0]).textContent.replace(/\s+/g, ' ')];
    parts.slice(1).forEach(p => { const t = text(p), s = t.textContent.replace(/\s+/g, ' '); if (said.includes(s)) return; said.push(s); const x = el('div', 'client-block'); x.append(el('h4', '', p.no), t.cloneNode(true)); td[2].append(x); });
    td[2].append(ways);

    // 4. items of all receipts in one table
    const box = td[3].querySelector('.item-container'), top = box.querySelector('.item-header'); td[3].replaceChildren(box); box.replaceChildren(top);
    parts.forEach(p => { const no = el('div', 'item-row jh-from'); no.append(el('div', '', p.no)); box.append(no);
      const c = p.row.cells[3].cloneNode(true), inner = c.querySelector('.item-container'); c.querySelector('.item-header').remove(); inner.replaceWith(...inner.childNodes); box.append(...c.childNodes); });

    td[4].textContent = Math.max(...parts.map(p => parseInt(p.row.cells[4].textContent, 10) || 0));

    // 5. the same icons, in the same places
    const cell = td[5], at = sel => cell.querySelector(sel), closeAll = ['Take payment and close all', () => open('/joint/' + id + '/close')];
    const eye = at('a[href^="/print3/"]'), link = at('.joint-link'), flag = at('.flag-toggle'), phone = at('.fa-phone').parentElement, truck = at('.transport-icon'), bin = at('a:has(> .fa-trash-can)');
    eye.href = '/print3/' + id; eye.title = 'Joint bill'; if (link) { link.href = '/joint/' + parts[0].id + '?change=1'; link.title = 'Change the linked receipts'; }
    press(at('a[href^="/print/"]'), () => ask('Challan of which receipt?', parts, p => open('/print/' + p.id)));
    press(at('a[href^="/return/"]'), () => ask('Open which receipt?', parts, p => open('/return/' + p.id), closeAll));
    press(at('a[href^="/addmoney/"]'), () => ask('Payment for which receipt?', parts, p => open('/addmoney/' + p.id), closeAll));
    press(at('a[href^="/adddropbox/"]'), () => ask('Dropbox: which receipt?', parts, p => open('/adddropbox/' + p.id)));
    press(flag, () => all(flagged, '.flag-toggle'));
    press(phone, () => ask('Phone call for which receipt?', parts, p => own(p, '.fa-phone').click()));
    press(truck, () => ask('Transport of which receipt?', parts, p => own(p, '.transport-icon').click()));
    press(bin, () => ask('Delete which receipt?', parts, p => own(p, 'a:has(> .fa-trash-can)').click()));
    const cut = el('a', 'jh-cut'); cut.href = '#'; cut.title = 'Unlink: separate receipts again'; cut.setAttribute('aria-label', cut.title); cut.append(el('i', 'fa-solid fa-link-slash')); bin.before(cut, ' ');
    press(cut, async () => {
      if (cut.dataset.busy || !confirm('Make these receipts separate again?\n' + g.receipts.map(r => r.no).join(', ') + '\nNothing is deleted. You can link them again.')) return;
      cut.dataset.busy = 1;
      try { const r = await fetch('/joint/' + id + '/unlink', { method: 'POST' }); if (!r.ok) throw 0; location.reload(); } catch (e) { delete cut.dataset.busy; alert('Could not unlink. Please check the internet and try again.'); }
    });

    // money of all together
    const sum = el('div'), use = g.due / g.advance * 100, warn = use > 100 ? 'Extremely Danger' : use > 75 ? 'Danger' : use > 50 ? 'Moderate Danger' : '';
    sum.append(el('h3', '', 'Security: ' + g.advance)); if (g.pending) { const p = el('h3', '', 'Pending: ' + g.pending); p.style.color = '#b45309'; sum.append(p); }
    sum.append(el('div', '', 'Final Amount: ' + g.due)); if (g.extra) { const x = el('div', '', 'Rent ' + g.rent + ' + charges ' + g.extra); x.style.cssText = 'font-size: 12px; opacity: .75'; sum.append(x); }
    const left = el('div', '', g.left < 0 ? 'To take: ' + -g.left : 'Left: ' + g.left + (g.days ? ' (' + g.days + (g.days === 1 ? ' day)' : ' days)') : '')); left.style.cssText = 'font-weight: bold; color: ' + (g.left < 0 ? '#b42318' : '#146534'); sum.append(left);
    if (warn) { const w = el('div', '', warn); w.style.cssText = use > 75 ? 'background-color: red; color: white; padding: 5px;' + (use > 100 ? 'font-weight: bold;' : '') : 'background-color: yellow; color: black; padding: 5px;'; sum.append(w); }
    cell.lastElementChild.replaceWith(sum);

    // Linked receipts are one account: the danger mark comes from all together, not from one of them
    parts.forEach(p => { const x = [...p.row.cells[5].lastElementChild.children].find(e => /^(Extremely |Moderate )?Danger$/.test(e.textContent.trim())); if (x) x.remove(); });

    // What is changed on one of the receipts (flag, truck, transport, checked amount) shows here too
    function sync() {
      if (pin) { const on = parts.some(pinned); pin.classList.toggle('pinned', on); pin.textContent = on ? '📌' : '📍'; }
      const f = parts.some(flagged); flag.dataset.flag = f ? 'on' : 'off'; flag.querySelector('i').classList.toggle('flag-on', f);
      const st = parts.map(p => own(p, '.transport-icon').getAttribute('data-state')); truck.classList.toggle('transport-red', st.includes('red')); truck.classList.toggle('transport-green', !st.includes('red') && st.includes('green'));
      labels.replaceChildren(); ways.replaceChildren();
      parts.forEach(p => {
        const b = own(p, '.st-box'), w = own(p, moves);
        if (b && b.children.length) { const line = el('div', 'st-box'); line.append(el('small', '', p.no));
          [...b.children].forEach(x => { const c = el(x.tagName === 'BUTTON' ? 'button' : x.tagName.toLowerCase(), x.className.replace(/\bst-b\b/, 'jh-b')); if (c.tagName === 'BUTTON') { c.type = 'button'; c.addEventListener('click', () => x.click()); } copy(x, c); line.append(' ', c); }); labels.append(line); }
        if (w) { const c = w.cloneNode(true); c.removeAttribute('onclick'); c.querySelector('.item-header > div').prepend(el('small', '', p.no + ' ')); c.addEventListener('click', () => w.click()); ways.append(c); }
      });
      const calls = parts.reduce((n, p) => { const s = p.row.querySelector('.fa-phone + span'); return n + (s ? parseInt(s.textContent, 10) || 0 : 0); }, 0); let badge = phone.querySelector('span');
      if (!badge && calls) { const s = parts.map(p => p.row.querySelector('.fa-phone + span')).find(Boolean); badge = s.cloneNode(true); phone.append(badge); } if (badge) badge.textContent = calls;
    }
    sync(); let due = 0; const watch = new MutationObserver(() => { if (!due) due = setTimeout(() => { due = 0; sync(); }, 0); });
    parts.forEach(p => { p.row.classList.add('joint-member'); [0, 1, 2, 5].forEach(k => watch.observe(p.row.cells[k], { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'data-state', 'data-flag'] })); });
    press(show, () => { opened.has(id) ? opened.delete(id) : opened.add(id); try { sessionStorage.setItem(KEY, JSON.stringify([...opened])); } catch (e) {} layout(); });
    return { id, rows: parts.map(p => p.row), tr, show };
  }
  const linked = Object.keys(rowsOf).filter(id => d.groups && d.groups[id] && d.groups[id].receipts.filter(r => rowsOf[id].some(x => x.id === r.id)).length > 1).map(linkedRow);

  // The separate receipts stay under their linked row, also after sorting; it goes away when search or filters leave none of them
  function layout() {
    linked.forEach(c => {
      const rows = c.rows.filter(r => r.isConnected).sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)); if (!rows.length) { c.tr.remove(); return; }
      if (rows[0].previousElementSibling !== c.tr) rows[0].before(c.tr);
      rows.slice(1).reduce((at, r) => { if (at.nextElementSibling !== r) at.after(r); return r; }, rows[0]);
      const n = rows.filter(r => !r.classList.contains('hide')).length, on = opened.has(c.id);
      c.tr.classList.toggle('hide', !n); c.tr.classList.toggle('open', on);
      rows.forEach(r => r.classList.toggle('joint-shut', !on));
      c.tr.style.backgroundColor = (rows.find(r => !r.classList.contains('hide')) || rows[0]).style.backgroundColor;
      c.show.textContent = on ? 'Hide receipts' : 'Show ' + n + (n === 1 ? ' receipt' : ' receipts'); c.show.setAttribute('aria-expanded', on);
    });
  }
  if (!linked.length) return;
  // They count as one receipt: in "Showing … of …" and in the numbers of the first column
  const body = document.querySelector('#mainTable tbody'), single = () => [...body.querySelectorAll('tr.receipt-row:not(.joint-member)')];
  function count() { const l = single(), t = document.querySelector('.result-count'); if (t) t.textContent = 'Showing ' + l.filter(r => !r.classList.contains('hide')).length + ' of ' + l.length + ' receipts'; }
  document.addEventListener('tt-list-filtered', () => { layout(); count(); }); layout(); count();
  single().forEach((r, i) => { r.cells[0].querySelector('div').textContent = i + 1; });
  linked.forEach(c => c.rows.forEach(r => { r.cells[0].querySelector('div').textContent = c.tr.cells[0].querySelector('div').textContent; }));
})();
