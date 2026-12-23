// The farma part of the 3D window (scaff-3d.js): one column with its plates, nut bolts and the wall. Sizes in feet.
(function () {
  const COLOR = { 9: '#2563eb', 12: '#ea580c', 15: '#15803d', 18: '#be185d', 21: '#0e7490', 24: '#7c3aed', 27: '#a16207' }, T = 1.5 / 12;   // a plate is 1.5 inch thick, so the bigger one is 3 inch wider

  // x across the plain plates, z across the bigger ones. Plain plates stand in front and behind, the bigger ones left and right.
  function scene(s) {
    if (!s.way) return null;
    const w = s.way.plain / 12, d = (s.way.over - 3) / 12, h = s.height, plates = [], walls = [];
    const plain = z => ({ size: s.way.plain, x: [0, w], y: [0, h], z: [z, z + T], out: 2 }), over = x => ({ size: s.way.over, x: [x, x + T], y: [0, h], z: [-T, d + T], out: 0 });
    plates.push(plain(-T), plain(d));
    for (const [left, gone] of [[true, s.walls > 0], [false, s.walls > 1]]) gone ? walls.push({ x: left ? [-0.4, 0] : [w, w + 0.4], y: [0, h + 0.4], z: [-1.3, d + 1.3], left }) : plates.push({ ...over(left ? -T : w), left });
    return { plates, walls, w, d, h, bolts: s.nuts / 4, bounds: [-T, w + T, -T, d + T], height: h, long: w, wide: d, man: -2.2, pad: 2, left: -2.9, high: false, paint, labels };
  }

  function paint(c) {
    const { g, at, eye, scale } = c, sc = this, fine = scale > 40;
    const poly = (pts, fill, line) => { g.beginPath(); pts.map(at).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = Math.max(0.6, scale * 0.008); g.stroke(); } };
    const side = (b, k, v) => { const [i, j] = [0, 1, 2].filter(n => n !== k), r = [b.x, b.y, b.z], p = (u, w) => { const q = []; q[k] = v; q[i] = u; q[j] = w; return q; }; return [p(r[i][0], r[j][0]), p(r[i][1], r[j][0]), p(r[i][1], r[j][1]), p(r[i][0], r[j][1])]; };
    // the sides of a box that can be seen from here
    const seen = b => [b.x, b.y, b.z].map((r, k) => (eye[k] < r[0] ? [k, r[0], -1] : eye[k] > r[1] ? [k, r[1], 1] : null)).filter(Boolean);
    const box = (b, fills, line) => seen(b).forEach(([k, v]) => poly(side(b, k, v), fills[k], line));

    const plate = p => {
      const col = COLOR[p.size], r = [p.x, p.y, p.z], k = p.out, across = k === 0 ? 2 : 0, outer = (r[k][0] + r[k][1]) / 2 > (k === 0 ? sc.w / 2 : sc.d / 2) ? r[k][1] : r[k][0];
      seen(p).forEach(([f, v]) => {
        poly(side(p, f, v), f === 1 ? '#f1f4f7' : f === k ? (v === outer ? '#c9d2db' : '#e3e8ed') : '#aab5c0', '#5b6672');
        if (f !== k || v !== outer) return;
        // outside: frame and ribs, in the colour of the size
        const [u0, u1] = r[across], q = (u, y) => { const o = []; o[k] = v; o[1] = y; o[across] = u; return o; }, bar = (a, b, y0, y1) => poly([q(a, y0), q(b, y0), q(b, y1), q(a, y1)], col, fine ? 'rgba(15,23,42,.45)' : null);
        const e = 0.1, ribs = Math.round(sc.h / 1.25);
        for (let i = 0; i <= ribs; i++) { const y = ((sc.h - e) * i) / ribs; bar(u0, u1, y, y + e); }
        bar(u0, u0 + e, 0, sc.h); bar(u1 - e, u1, 0, sc.h);
        // nut bolts, where this plate closes over the edges of the plain ones
        if (k === 0) for (const u of [u0 + T / 2, u1 - T / 2]) for (let i = 0; i < sc.bolts; i++) { const b = at(q(u, (sc.h * (i + 0.5)) / sc.bolts)); g.beginPath(); g.arc(b[0], b[1], Math.max(1.6, scale * 0.035), 0, 7); g.fillStyle = '#111827'; g.fill(); if (fine) { g.lineWidth = 1; g.strokeStyle = '#fff'; g.stroke(); } }
      });
    };
    const wall = q => {
      const near = q.left ? eye[0] < 0 : eye[0] > sc.w; g.save(); if (near) g.globalAlpha = 0.16;   // a wall in front is only a shadow, to see the column
      box(q, ['#d9b99b', '#e8d3bd', '#c9a585'], '#a98563');
      if (!near) { const v = q.left ? q.x[1] : q.x[0]; g.strokeStyle = 'rgba(140,100,70,.45)'; g.lineWidth = Math.max(0.5, scale * 0.01); for (let y = 0.5; y < q.y[1]; y += 0.5) { const a = at([v, y, q.z[0]]), b = at([v, y, q.z[1]]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } }
      g.restore();
    };
    // Back to front. The left and right pieces lie outside x = 0 and x = w, everything else between them.
    const beside = left => () => { if (left) c.man && eye[0] >= 0 && c.person(); [...sc.walls, ...sc.plates.filter(p => p.out === 0)].filter(p => p.left === left).forEach(p => (sc.walls.includes(p) ? wall(p) : plate(p))); if (left) c.man && eye[0] < 0 && c.person(); };
    const middle = () => {
      const [front, back] = sc.plates.filter(p => p.out === 2), concrete = { x: [0, sc.w], y: [0, sc.h - 0.25], z: [0, sc.d] }, cast = () => box(concrete, ['#b9b6ae', '#cfccc4', '#b9b6ae'], '#8b887f');
      (eye[2] > sc.d ? [() => plate(front), cast, () => plate(back)] : eye[2] < 0 ? [() => plate(back), cast, () => plate(front)] : [() => plate(front), () => plate(back), cast]).forEach(f => f());
    };
    (eye[0] > sc.w ? [beside(true), middle, beside(false)] : eye[0] < 0 ? [beside(false), middle, beside(true)] : [beside(true), beside(false), middle]).forEach(f => f());
  }

  function labels(c) {
    const { label, eye, close } = c, sc = this, y = close ? sc.h - 0.75 : 0, dy = close ? 0 : 16;
    const front = eye[2] < sc.d / 2, right = eye[0] > sc.w / 2, o = close ? 0 : 1, sideways = Math.abs(eye[0] - sc.w / 2), ahead = Math.abs(eye[2] - sc.d / 2);
    if (ahead > sideways * 0.35) label([sc.w / 2, y, front ? -T : sc.d + T], sc.plates[0].size + '"', o * (front === right ? -9 : 9) * (sideways > ahead * 0.35 ? 1 : 0), dy);
    const over = sc.plates.find(p => p.out === 0 && p.left === !right); if (over && sideways > ahead * 0.35) label([right ? sc.w + T : -T, y, sc.d / 2], over.size + '"', o * (front === right ? 11 : -11) * (ahead > sideways * 0.35 ? 1 : 0), dy);
    if (!close) label([right ? sc.w + T : -T, sc.h, front ? -T : sc.d + T], sc.h + ' ft', right === front ? 26 : -26, 4);
  }

  window.tt3dKinds = window.tt3dKinds || {};
  window.tt3dKinds.farma = {
    scene, host: 'heightfarma[]', wait: 'Write the two sides of the column.',
    title: s => 'Farma ' + s.side1 + '" × ' + s.side2 + '", ' + s.height + ' ft' + (s.sets > 1 ? ' · ' + s.sets + ' sets' : ''),
    key: (s, sc) => { const n = {}; sc.plates.forEach(p => { n[p.size] = (n[p.size] || 0) + 1; }); return [...Object.keys(n).map(k => [COLOR[k], 'Plate ' + k + '": ' + n[k]]), ['#111827', 'Nut bolt: ' + s.nuts, 'dot'], ...(s.walls ? [['#d9b99b', s.walls > 1 ? 'Walls' : 'Wall', 'chali']] : []), ...(s.sets > 1 ? [[null, s.walls && s.at < s.sets ? 'one set at the wall' : 'for one set']] : [])]; },
  };
})();
