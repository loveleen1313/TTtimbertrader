// Farma plates, nut bolts, keys and usual rent filled in from size, height and quantity (New receipt, Add farma and Edit farma).
// One set is one column: 2 plates as wide as one side, and 2 that are 3 inch bigger than the other side, because they
// close over the edges of the first two. 9 x 12 = 2 of 9 + 2 of 15, or 2 of 12 + 2 of 12.
// At a wall: wall on one side = one bigger plate less (3 plates), walls on both sides = only the 2 plain ones.
(function () {
  const SIZES = [9, 12, 15, 18, 21, 24, 27], NUTS = { 5: 12, 6: 16, 9: 24, 10: 24 }, RENT = { 5: 70, 6: 70, 9: 150, 10: 150 }, KEYS = 2;
  // From past receipts: for these the plain plates mostly go on the bigger side (9 x 18 = 12 + 18)
  const BIG_SIDE_PLAIN = ['9x18', '12x18', '12x21'];

  // The ways to make a column, the usual one first: plain = as wide as that side, over = the other side + 3
  function ways(side1, side2) {
    const a = Math.min(side1, side2), b = Math.max(side1, side2);
    if (!SIZES.includes(a) || !SIZES.includes(b)) return [];
    const l = [{ plain: a, over: b + 3 }]; if (a !== b) l.push({ plain: b, over: a + 3 });
    if (BIG_SIDE_PLAIN.includes(a + 'x' + b) || b === 24) l.reverse();
    return l.filter(w => SIZES.includes(w.over));
  }

  // Plates for all sets. walls: 0, 1 or 2; at: how many of the sets stand at the wall
  function plates(way, sets, walls, at) {
    const p = {}; if (!way) return p;
    const over = 2 * sets - (walls || 0) * Math.min(sets, at === undefined ? sets : at);
    p[way.plain] = 2 * sets; if (over) p[way.over] = (p[way.over] || 0) + over;
    return p;
  }
  const words = (way, walls) => { const p = plates(way, 1, walls); return SIZES.filter(s => p[s]).map(s => p[s] + ' of ' + s + '"').join(' + '); };

  const rowsBox = document.getElementById('formm-rows'); if (!rowsBox) { window.ttFarma = { ways, plates, words }; return; }
  const get = (row, n) => row.querySelector('[name="' + n + '"]'), nut = document.querySelector('[name="nutboltfarma"]'), key = document.querySelector('[name="keyfarma"]');
  // On Add farma the receipt may already have nut bolts; the box holds the total of the receipt
  const before = { nut: Number(nut && nut.defaultValue) || 0, key: Number(key && key.defaultValue) || 0 };
  const whole = v => Math.max(0, Math.floor(v) || 0);

  function say(at, text, warn) {
    let note = at.parentElement.querySelector(':scope > .sets-note');
    if (!note) { if (!text) return null; note = document.createElement('small'); note.className = 'sets-note'; at.after(note); }
    note.style.cssText = 'display:block;margin-top:4px;font-size:12px;font-weight:600;color:' + (warn ? '#b54708' : '#067647'); note.textContent = text;
    return note;
  }

  // Wall choice, beside the height
  function wallBox(row) {
    if (row.querySelector('.fwall')) return;
    row.querySelectorAll('input').forEach(e => { e.autocomplete = 'off'; });   // only our own list, not what Chrome remembers from before
    const height = get(row, 'heightfarma[]').parentElement, box = document.createElement('div'); box.id = 'Wrapper'; box.className = 'fwallbox';
    box.innerHTML = '<label>Wall:</label><select class="fwall" aria-label="Wall"><option value="0">No wall (4 sides)</option><option value="1">Wall on 1 side (3 plates)</option><option value="2">Walls on 2 sides (2 plates)</option></select>' +
      '<span class="fwall-at" style="display:none;margin-top:6px;font-size:12px;font-weight:600">Sets at the wall <input type="number" autocomplete="off" min="1" step="1" class="fwall-n" aria-label="Sets at the wall" style="width:70px"></span>';
    height.after(box);
    // names for the layout (calc-rows.css)
    const main = height.parentElement, plate = get(row, 'farmaplate9inch[]').parentElement.parentElement, bar = document.createElement('div'); bar.className = 'tbar';
    row.classList.add('tight'); main.classList.add('fmain'); plate.classList.add('fplates'); plate.before(bar);
    const n = row.querySelector('[name="nutboltfarma"]'); if (n) n.parentElement.parentElement.classList.add('fnuts');
  }

  // Edit farma (data-saved): the saved numbers stand in the boxes. Find how these plates were worked out, so that they follow
  // when sets, height or wall are changed. Plates written by hand stay as they are until the size of the column is changed.
  function startSaved(row) {
    const val = n => get(row, n).value, height = parseInt(val('heightfarma[]').replace(/\D/g, ''), 10), sets = whole(val('quantityfarma[]')), count = Math.max(1, sets);
    const list = ways(parseFloat(val('length1[]')) || 0, parseFloat(val('length2[]')) || 0), same = p => SIZES.every(s => (p[s] || 0) === whole(val('farmaplate' + s + 'inch[]')));
    let found = null;
    for (const walls of [0, 1, 2]) for (let at = count; at >= (walls ? 1 : count) && !found; at--) { const i = list.findIndex(w => same(plates(w, count, walls, at))); if (i >= 0) found = { i, walls, at }; }
    if (found) { row.dataset.way = found.i; row.querySelector('.fwall').value = found.walls; if (found.at !== count) row.querySelector('.fwall-n').value = found.at; } else row.dataset.hand = 1;
    SIZES.forEach(s => { const box = get(row, 'farmaplate' + s + 'inch[]'); box.dataset.auto = found ? box.value : ' '; });
    const rent = get(row, 'ratefarma[]'); if (Number(rent.value) === RENT[height]) rent.dataset.auto = rent.value;
    before.nut -= sets * (NUTS[height] || 0);   // the nut bolts of the other farma on this receipt
    before.edit = true; fill(row, false);
  }

  function fill(row, sizeChanged) {
    if (sizeChanged) delete row.dataset.hand;
    const side = n => parseFloat(get(row, n).value) || 0, s1 = side('length1[]'), s2 = side('length2[]'), sets = whole(get(row, 'quantityfarma[]').value), height = parseInt(get(row, 'heightfarma[]').value.replace(/\D/g, ''), 10);
    const both = s1 > 0 && s2 > 0, list = both ? ways(s1, s2) : [], pick = Math.min(Number(row.dataset.way) || 0, Math.max(0, list.length - 1)), way = list[pick];
    const walls = Number(row.querySelector('.fwall').value), n = row.querySelector('.fwall-n'), count = Math.max(1, sets), at = n.value === '' ? count : Math.min(count, Math.max(1, whole(n.value)));
    row.querySelector('.fwall-at').style.display = walls && count > 1 ? 'block' : 'none'; n.placeholder = count; n.max = count;
    const p = plates(way, count, walls, at), typed = sizeChanged && way;
    for (const s of SIZES) {
      const box = get(row, 'farmaplate' + s + 'inch[]');
      // a number typed by hand (extra plates) stays, until the size of the column is changed
      if (!typed && box.value !== (box.dataset.auto || '')) continue;
      box.value = box.dataset.auto = p[s] ? String(p[s]) : '';
    }
    const rent = get(row, 'ratefarma[]'); if (rent.value === (rent.dataset.auto || '')) rent.value = rent.dataset.auto = both && RENT[height] ? String(RENT[height]) : '';
    total(row);
    // the line between the boxes and the plates
    const bar = row.querySelector('.tbar'); let note = bar.querySelector('.sets-note'); bar.querySelectorAll('.use-other').forEach(b => b.remove());
    if (!note && both) { note = document.createElement('small'); note.className = 'sets-note'; bar.prepend(note); }
    if (note) {
      note.style.cssText = 'font-size:13px;font-weight:600;color:' + (way ? '#067647' : '#b54708') + (both ? '' : ';display:none');
      note.textContent = way ? words(way, walls) + (count > 1 ? ' for one set. Plates below are for all ' + count + ' sets' : '') : 'Write the plates by hand';
    }
    if (note && row.dataset.hand) note.textContent = 'These plates were written by hand. If you change sets or size, check them';
    if (list.length > 1) {
      const btn = document.createElement('button'), other = list[1 - pick]; btn.type = 'button'; btn.className = 'use-other';
      btn.style.cssText = 'display:block;width:auto;margin:4px 0 0;padding:5px 10px;border:1px solid #2563eb;border-radius:8px;background:#fff;color:#2563eb;font:inherit;font-size:12px;font-weight:600;cursor:pointer';
      btn.textContent = 'Use ' + words(other, walls); btn.addEventListener('click', () => { row.dataset.way = 1 - pick; fill(row, true); }); note.after(btn);
    }
    // for the 3D picture (farma-3d.js)
    row.dispatchEvent(new CustomEvent('ttscaff', { bubbles: true, detail: { kind: 'farma', ready: both, side1: s1, side2: s2, height, way, walls, sets: count, at, nuts: NUTS[height] || 0 } }));
  }

  function total(row) { const t = get(row, 'totalfarma[]'), r = parseFloat(get(row, 'ratefarma[]').value), q = whole(get(row, 'quantityfarma[]').value); t.value = r && q ? r * q : ''; }

  // Nut bolts of all rows together
  function nuts() {
    if (!nut || !key || before.nut < 0) return;   // below 0: written by hand, stays
    let n = 0; rowsBox.querySelectorAll('.formm-row').forEach(row => { n += whole(get(row, 'quantityfarma[]').value) * (NUTS[parseInt(get(row, 'heightfarma[]').value.replace(/\D/g, ''), 10)] || 0); });
    nut.value = n + before.nut || ''; key.value = before.key || (n ? KEYS : '');
    say(nut, before.nut && n ? (before.edit ? before.nut + ' for the other farma + ' + n + ' for this' : before.nut + ' given before + ' + n + ' now') : '');
  }

  const change = e => {
    const row = e.target.closest('.formm-row'); if (!row) return; const n = e.target.name;
    if (n === 'length1[]' || n === 'length2[]') { row.dataset.way = ''; fill(row, true); }
    else if (n === 'quantityfarma[]' || n === 'heightfarma[]') { fill(row, false); nuts(); }
    else if (n === 'ratefarma[]') total(row);
    else if (e.target.matches('.fwall, .fwall-n')) { if (e.target.matches('.fwall')) row.querySelector('.fwall-n').value = ''; fill(row, false); }
  };
  rowsBox.addEventListener('input', change);
  rowsBox.querySelectorAll('.formm-row').forEach(wallBox);
  rowsBox.querySelectorAll('.formm-row[data-saved]').forEach(startSaved);
  new MutationObserver(l => { if (!l.some(m => m.target === rowsBox)) return; rowsBox.querySelectorAll('.formm-row').forEach(wallBox); if (l.some(m => m.removedNodes.length)) nuts(); }).observe(rowsBox, { childList: true });
  window.ttFarma = { ways, plates, words };
})();
