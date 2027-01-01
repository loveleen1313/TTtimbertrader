// New estimate: rates come from the rate list, every change shows the new total at once (same sums as estimateMath on the server)
(function () {
  const D = JSON.parse(document.getElementById('estData').textContent), $ = id => document.getElementById(id), { num, rs, add } = cn, r2 = n => Math.round(n * 100) / 100;
  const form = $('est'), type = $('type'), floors = $('floors'), works = $('works'), pack = () => D.rates.packages.find(p => p.key === type.value);
  const rate = (p, i) => p.rates[Math.min(i, p.rates.length - 1)], lines = box => [...box.querySelectorAll('.ln')];
  const floor = f => { const r = add(floors), i = r.querySelectorAll('input'); i[0].value = f.name; i[1].value = f.area || ''; i[2].value = f.rate || ''; return r; };
  D.floors.forEach(floor);
  D.extras.forEach(x => { const r = add(works); r.querySelector('.nm').value = x.name; r.querySelector('.qt').value = x.qty; r.querySelector('.un').value = x.unit; r.querySelector('.rt').value = x.rate; });
  $('addFloor').addEventListener('click', () => {
    const l = lines(floors), p = pack(), before = l[l.length - 1];
    floor({ name: D.names[l.length] || (l.length) + 'th floor', area: before ? before.querySelector('.ar').value : '', rate: p ? rate(p, l.length) : '' }).querySelector('.ar').focus(); sum();
  });
  // another kind of work: its rates go in the floors
  type.addEventListener('change', () => { const p = pack(); if (p) { if (!lines(floors).length) floor({ name: D.names[0] }); lines(floors).forEach((l, i) => { l.querySelector('.rt').value = rate(p, i); }); } look(); sum(); });
  function look() {
    const p = pack(); $('house').hidden = !p; $('what').textContent = p ? p.what + '.' : '';
    $('wl').replaceChildren(...D.rates.works.map(w => { const o = document.createElement('option'); o.value = w.name; return o; }));
  }
  works.addEventListener('change', e => {       // a work of the rate list brings its unit and rate
    if (!e.target.classList.contains('nm')) return;
    const w = D.rates.works.find(x => x.name.toLowerCase() === e.target.value.trim().toLowerCase()), l = e.target.closest('.ln'); if (!w) return;
    const p = pack(); l.querySelector('.un').value = w.unit; l.querySelector('.rt').value = (p && !p.material ? w.labour : w.full) || w.labour || w.full; sum();
  });
  function sum() {
    const on = !!pack(); let house = 0, area = 0, more = 0;
    lines(floors).forEach(l => { const a = num(l.querySelector('.ar').value), x = r2(a * num(l.querySelector('.rt').value)); l.querySelector('.amt').textContent = rs(x); if (on) { house += x; area += a; } });
    lines(works).forEach(l => { const x = r2(num(l.querySelector('.qt').value) * num(l.querySelector('.rt').value)); l.querySelector('.amt').textContent = rs(x); more += x; });
    const disc = Math.min(num($('disc').value), house + more), net = r2(house + more - disc), gst = $('gst').checked ? r2(net * 0.18) : 0;
    $('tA').textContent = 'House' + (area ? ', ' + cn.INR.format(area) + ' sq ft' : ''); $('tHouse').textContent = rs(house); $('tMore').textContent = rs(more);
    $('rDisc').hidden = !disc; $('tDisc').textContent = rs(-disc); $('rGst').hidden = !gst; $('tGst').textContent = rs(gst); $('tAll').textContent = rs(Math.round(net + gst));
  }
  form.addEventListener('input', sum); form.addEventListener('change', sum);
  form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.nodeName === 'INPUT') e.preventDefault(); });
  look(); sum();
})();
