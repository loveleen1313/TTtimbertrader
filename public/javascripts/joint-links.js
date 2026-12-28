// Receipts list. Linked receipts (one joint bill) show as one card; "Show" opens the separate receipts under it, "Unlink" makes them separate again.
// Not linked: a grey link icon next to the bill icon when this customer has more open receipts.
(async function () {
  let d; try { const r = await fetch('/joint/links.json'); if (!r.ok) return; d = await r.json(); } catch (e) { return; }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const icon = n => el('i', 'fa-solid fa-' + n), rs = n => (n < 0 ? '-' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');
  const day = v => new Date(v).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

  const rowsOf = {};   // id of the link -> its rows in this list
  document.querySelectorAll('td a[href^="/print3/"]').forEach(a => {
    const id = a.getAttribute('href').split('/')[2], on = d.linked[id], more = d.several[id], row = a.closest('tr.receipt-row');
    if (on && row) (rowsOf[on.id] = rowsOf[on.id] || []).push(row);
    if (!on && !more) return;
    const k = el('a', 'joint-link' + (on ? ' on' : '')), i = icon('link'), t = on ? 'Linked with ' + on.others.join(', ') : 'This customer has ' + more + ' open receipts: link them';
    k.href = '/joint/' + id; k.title = t; k.setAttribute('aria-label', t); i.style.color = on ? '#2563eb' : '#98a2b3'; k.append(i); a.after(' ', k);
  });

  const KEY = 'ttJointOpen', opened = new Set((() => { try { return JSON.parse(sessionStorage.getItem(KEY)) || []; } catch (e) { return []; } })());
  const cards = Object.keys(rowsOf).filter(id => rowsOf[id].length > 1 && d.groups && d.groups[id]).map(id => {
    const g = d.groups[id], rows = rowsOf[id], tr = el('tr', 'joint-head'), td = el('td'), box = el('div', 'jh'); td.colSpan = 6; tr.append(td); td.append(box);
    const who = el('div', 'jh-who'), title = el('div', 'jh-no'); title.append(icon('link'), ' ', g.receipts.map(r => r.no).join(' + '));
    who.append(title, el('div', 'jh-name', g.name), el('div', 'jh-sub', [g.phone, g.address].filter(Boolean).join(' · ')), el('div', 'jh-sub', 'First given ' + day(g.receipts[0].date) + ' · last ' + day(g.receipts[g.receipts.length - 1].date)));
    const items = el('div', 'jh-items'); items.append(el('b', '', 'With the customer'), el('span', '', g.items.map(x => x.name + ' × ' + x.qty).join(', ') || 'Nothing, all came back'));
    const money = el('div', 'jh-money'), left = g.advance - g.due, use = g.advance > 0 ? g.due / g.advance : g.due > 0 ? 9 : 0;
    [['Security', rs(g.advance)], ['Bill so far', rs(g.due)], [left < 0 ? 'To take' : 'Left', rs(Math.abs(left))]].forEach(([k, v], i) => { const c = el('div', i === 2 && use > 0.75 ? 'bad' : i === 2 && use > 0.5 ? 'low' : ''); c.append(el('small', '', k), el('b', '', v)); money.append(c); });
    if (g.pending) { const c = el('div', 'low'); c.append(el('small', '', 'Pending'), el('b', '', rs(g.pending))); money.append(c); }
    const acts = el('div', 'jh-acts'), show = el('button', 'jh-show'); show.type = 'button';
    const link = (href, ic, text) => { const a = el('a'); a.href = href; a.append(icon(ic), ' ', text); return a; };
    const cut = el('button', 'jh-cut'); cut.type = 'button'; cut.append(icon('link-slash'), ' Unlink');
    acts.append(show, link('/print3/' + id, 'eye', 'Joint bill'), link('/joint/' + id + '/close', 'circle-check', 'Close all'), link('/joint/' + g.receipts[0].id + '?change=1', 'pen-to-square', 'Change'), cut);
    box.append(who, items, money, acts);
    rows.forEach(r => r.classList.add('joint-member'));
    show.addEventListener('click', () => { opened.has(id) ? opened.delete(id) : opened.add(id); try { sessionStorage.setItem(KEY, JSON.stringify([...opened])); } catch (e) {} layout(); });
    cut.addEventListener('click', async () => {
      if (!confirm('Make these receipts separate again?\n' + g.receipts.map(r => r.no).join(', ') + '\nNothing is deleted. You can link them again.')) return;
      cut.disabled = true;
      try { const r = await fetch('/joint/' + id + '/unlink', { method: 'POST' }); if (!r.ok) throw 0; location.reload(); } catch (e) { cut.disabled = false; alert('Could not unlink. Please check the internet and try again.'); }
    });
    return { id, rows, tr, show };
  });

  // The rows of one link stay together under their card, also after sorting; the card goes away when search or filters leave none of them
  function layout() {
    cards.forEach(c => {
      const rows = c.rows.filter(r => r.isConnected).sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)); if (!rows.length) { c.tr.remove(); return; }
      if (rows[0].previousElementSibling !== c.tr) rows[0].before(c.tr);
      rows.slice(1).reduce((at, r) => { if (at.nextElementSibling !== r) at.after(r); return r; }, rows[0]);
      const n = rows.filter(r => !r.classList.contains('hide')).length, open = opened.has(c.id);
      c.tr.classList.toggle('hide', !n); c.tr.classList.toggle('open', open);
      rows.forEach(r => r.classList.toggle('joint-shut', !open));
      c.show.replaceChildren(icon(open ? 'chevron-up' : 'chevron-down'), ' ' + (open ? 'Hide' : 'Show ' + n + (n === 1 ? ' receipt' : ' receipts'))); c.show.setAttribute('aria-expanded', open);
    });
  }
  if (!cards.length) return;
  document.addEventListener('tt-list-filtered', layout); layout();
})();
