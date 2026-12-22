// Receipts list: a link icon next to the bill icon. Blue: already on a joint bill. Grey: this customer has more open receipts.
(async function () {
  let d; try { const r = await fetch('/joint/links.json'); if (!r.ok) return; d = await r.json(); } catch (e) { return; }
  document.querySelectorAll('td a[href^="/print3/"]').forEach(a => {
    const id = a.getAttribute('href').split('/')[2], on = d.linked[id], more = d.several[id];
    if (!on && !more) return;
    const k = document.createElement('a'), i = document.createElement('i'), t = on ? 'One bill with ' + on.others.join(', ') : 'This customer has ' + more + ' open receipts: make one bill';
    k.href = '/joint/' + id; k.className = 'joint-link' + (on ? ' on' : ''); k.title = t; k.setAttribute('aria-label', t);
    i.className = 'fa-solid fa-link'; i.style.color = on ? '#2563eb' : '#98a2b3'; k.append(i); a.after(' ', k);
  });
})();
