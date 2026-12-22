// Joint bill: tick the receipts, see the total before making the bill
(function () {
  const $ = id => document.getElementById(id), { rows } = JSON.parse($('jpData').textContent);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const rs = n => '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');
  const day = d => new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const say = v => (v > 0 ? rs(v) + ' to take' : v < 0 ? rs(v) + ' to give back' : 'Settled');

  function row(r) {
    const l = el('label', 'jp-row' + (r.other ? ' off' : '')), box = el('input'), a = el('div'), m = el('div', 'm');
    box.type = 'checkbox'; box.name = 'receipts'; box.value = r.id; box.checked = r.tick; box.disabled = !!r.other;
    const no = el('b', '', r.no || 'No number');
    a.append(no); if (r.dropbox) a.append(el('span', 'jp-tag', 'In Dropbox'));
    a.append(el('small', '', [day(r.date), r.name, r.address].filter(Boolean).join(' · ')), el('small', '', r.items ? 'Still out: ' + r.items : 'All material is back'));
    if (r.other) { const s = el('small', '', 'Already on another joint bill. '), k = el('a', '', 'Open it'); k.href = '/print3/' + r.other; s.append(k); a.append(s); }
    const v = r.due - r.advance;
    m.append(el('b', v > 0 ? 'take' : '', say(v)), el('small', '', 'Rent ' + rs(r.due) + ' · Advance ' + rs(r.advance)));
    l.append(box, a, m); return l;
  }
  function sum() {
    const on = rows.filter(r => !r.other && $('jpList').querySelector('input[value="' + r.id + '"]').checked), due = on.reduce((s, r) => s + r.due, 0), adv = on.reduce((s, r) => s + r.advance, 0);
    $('jpSum').replaceChildren(el('b', '', say(due - adv)), el('span', '', on.length + (on.length === 1 ? ' receipt' : ' receipts') + ' · Rent ' + rs(due) + ' · Advance ' + rs(adv)));
    $('jpGo').disabled = on.length < 2;
    const free = rows.filter(r => !r.other).length;
    $('jpAll').hidden = free < 3; $('jpAll').textContent = on.length === free ? 'Untick all' : 'Tick all';
  }
  $('jpList').append(...rows.map(row));
  if (rows.length < 2) $('jpList').append(el('p', 'hint', 'This customer has only one open receipt. If another one is under a different phone number, add it below.'));
  $('jpList').addEventListener('change', sum); sum();
  $('jpAll').addEventListener('click', () => { const want = $('jpAll').textContent === 'Tick all'; $('jpList').querySelectorAll('input:not(:disabled)').forEach(c => { c.checked = want; }); sum(); });

  async function add() {
    const no = $('jpNo').value.trim(), err = $('jpErr'), bad = t => { err.textContent = t; err.hidden = !t; };
    if (!no) return $('jpNo').focus();
    $('jpAdd').disabled = true; bad('');
    try {
      const q = await fetch('/joint/find.json?no=' + encodeURIComponent(no)), d = await q.json();
      if (!q.ok) return bad(d.error || 'Not found.');
      const there = $('jpList').querySelector('input[value="' + d.id + '"]');
      if (there) { if (!there.disabled) there.checked = true; }
      else { d.tick = true; rows.push(d); $('jpList').append(row(d)); }
      $('jpNo').value = ''; sum();
    } catch (e) { bad('Please check the internet and try again.'); }
    finally { $('jpAdd').disabled = false; }
  }
  $('jpAdd').addEventListener('click', add);
  $('jpNo').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
})();
