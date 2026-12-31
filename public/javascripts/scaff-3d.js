// 3D picture of what is being written: scaffolding here, farma in farma-3d.js (the window, turning and zoom are shared).
// Every cuplock, ledger and pin of one set is drawn, so the picture and the part numbers always agree.
// Chalis (wooden and steel) typed on the form lie on the top ledgers, wheels stand under the legs.
// scaff-parts.js sends 'ttscaff' whenever length, height, breadth or quantity changes.
(function () {
  const KINDS = {
    cuplock10: ['Cuplock 10ft', '#1d4ed8', 4], cuplock8: ['Cuplock 8ft', '#0e7490', 4], cuplock5: ['Cuplock 5ft', '#7c3aed', 4],
    ledger5: ['Ledger 5ft', '#ea580c', 2.6], ledger3: ['Ledger 3ft', '#15803d', 2.6], ledger65: ['Ledger 6.5ft', '#be185d', 2.6], pin: ['Pin', '#111827', 0],
  };
  const LEDGER = { 3: 'ledger3', 5: 'ledger5', 6.5: 'ledger65' };

  const CHALIS = { wood: ['Wooden Chali', 'repeating-linear-gradient(#c8904f 0 2px, #9a6330 2px 3px)'], steel: ['Steel Chali', 'repeating-linear-gradient(#dfe5eb 0 2px, #56616e 2px 3px)'] };
  const WIDE = 1.4, THICK = 0.17;   // one chali, in feet

  // Where the chalis go: 5 ft and 6.5 ft parts get a full floor first (2 on 3 ft breadth), then the 3 ft part, then the extra ones.
  // Too many to lie side by side: narrower, and after that a second layer.
  // A breadth of 5 + 5 is two such floors side by side; the first is filled before the second.
  function lay(kinds, bays, xs, across, zs, y) {
    const places = [], order = [];
    across.forEach((wide, j) => {
      const lane = bays.map((w, i) => ({ w, i, wide, z: zs[j], j, list: [] })), full = Math.round(wide / 1.5); places.push(...lane);
      for (const part of [lane.filter(p => p.w !== 3), lane.filter(p => p.w === 3)]) for (let r = 0; r < full; r++) order.push(...part);
    });
    kinds.forEach((k, n) => (n < order.length ? order[n] : places[(n - order.length) % places.length]).list.push(k));
    const out = [];
    places.forEach(({ list, i, j: lane, wide, z }) => {
      const most = Math.floor(wide / 0.7);
      for (let layer = 0; layer * most < list.length; layer++) {
        const row = list.slice(layer * most, (layer + 1) * most), step = Math.min(WIDE + 0.06, (wide - 0.1) / row.length), z0 = z + (wide - step * row.length) / 2, y0 = y + 0.05 + layer * (THICK + 0.02);
        row.forEach((k, j) => out.push({ k, layer, x: [xs[i] + 0.08, xs[i + 1] - 0.08], y: [y0, y0 + THICK], z: [z0 + j * step + 0.03, z0 + (j + 1) * step - 0.03], seed: i * 7 + j * 3 + layer + lane * 5 }));
      }
    });
    return out;
  }

  // Wheels go under the corner legs first. The whole scaffolding then stands higher by LIFT.
  const LIFT = 1.35;
  function wheelsUnder(n, xs, zs) {
    const end = (l, v) => (v === l[0] || v === l[l.length - 1] ? 0 : 1), legs = xs.flatMap(x => zs.map(z => ({ x, z, inner: end(xs, x) + end(zs, z) })));
    return legs.sort((a, b) => a.inner - b.inner).slice(0, n).map((l, i) => ({ ...l, turned: 0.35 + ((i * 7) % 5) * 0.12 }));   // each wheel is turned a little differently
  }

  // Cups on one cuplock: the top edge of the highest bottom cup is 1.5 ft below the top end of the pipe (as the shop says),
  // the others go down evenly to just above the lower end. The ledgers sit in the cups counted here from the top.
  const CUPS = { 10: [6, [0, 3]], 8: [5, [0, 2]], 5: [3, [0]] }, CUP_TOP = 1.5, CUP_LOW = 0.3;
  const cupsOf = h => { const [n, shut] = CUPS[h]; return Array.from({ length: n }, (_, i) => ({ y: h - CUP_TOP - ((h - CUP_TOP - CUP_LOW) * i) / (n - 1), shut: shut.includes(i) })); };

  // All pieces of one set, in feet: x along the length, y up, z across. A pin is a point.
  function model(s) {
    const b = window.ttScaffBays(s.length, s.with65, true), a = window.ttScaffAcross(s.breadth);
    if (!b || !a || !Object.keys(window.ttScaffOneSet(s.length, s.height, s.breadth, s.with65)).length) return null;
    const list = n => [...Array(n.five).fill(5), ...Array(n.six).fill(6.5), ...Array(n.three).fill(3)], stand = l => l.reduce((at, w) => [...at, at[at.length - 1] + w], [0]);
    const bays = list(b), across = list(a), xs = stand(bays), zs = stand(across), wide = zs[zs.length - 1], pieces = [];   // where the legs stand
    const uprights = Array(Math.floor(s.height / 10)).fill(10), top = s.height % 10; if (top) uprights.push(top);
    const cups = []; uprights.reduce((y, h) => { cupsOf(h).forEach(c => cups.push({ y: y + c.y, shut: c.shut, of: 'cuplock' + h })); return y + h; }, 0);
    const ys = cups.filter(c => c.shut).map(c => c.y).sort((m, n) => m - n);   // the heights where ledgers go round
    for (const x of xs) for (const z of zs) {
      let y = 0;
      uprights.forEach((h, i) => { if (i) pieces.push({ k: 'pin', a: [x, y, z] }); pieces.push({ k: 'cuplock' + h, a: [x, y, z], b: [x, y + h, z] }); y += h; });
    }
    for (const x of xs) for (const z of zs) for (const c of cups) pieces.push({ k: 'cup', a: [x, c.y, z], shut: c.shut, of: c.of });
    for (const y of ys) {
      bays.forEach((w, i) => { for (const z of zs) pieces.push({ k: LEDGER[w], a: [xs[i], y, z], b: [xs[i + 1], y, z] }); });
      for (const x of xs) across.forEach((w, i) => pieces.push({ k: LEDGER[w], a: [x, y, zs[i]], b: [x, y, zs[i + 1]] }));
    }
    // chalis and wheels are typed for all sets; one set is drawn
    const each = n => Math.min(200, Math.ceil((n || 0) / (s.sets || 1))), deck = ys[ys.length - 1];
    const chalis = lay([...Array(each(s.wood)).fill('wood'), ...Array(each(s.steel)).fill('steel')], bays, xs, across, zs, deck);
    const legs = xs.length * zs.length, wheels = wheelsUnder(each(s.wheel), xs, zs);
    return { legs, wheels, low: wheels.length ? -LIFT : 0, pieces, bays, xs, across, zs, wide, height: s.height, deck, chalis, long: xs[xs.length - 1], bounds: [0, xs[xs.length - 1], 0, wide], left: -4, pad: 4, high: chalis.length > 0 };
  }

  let box, canvas, state = null, from = null, scene = null, yaw = -0.6, pitch = 0.22, zoom = 1, view = '3d';
  const phone = () => innerWidth <= 768;
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, load = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  function build() {
    const css = document.createElement('style');
    css.textContent = `
      #s3d { position: fixed; right: 18px; bottom: 18px; width: 400px; z-index: 9998; background: #fff; color: #101828; border: 1px solid #d0d5dd; border-radius: 14px; box-shadow: 0 12px 40px rgba(0,0,0,.35); font-family: Inter, system-ui, "Segoe UI", sans-serif; overflow: hidden; }
      #s3d[hidden] { display: none; }
      #s3d .h { display: flex; align-items: center; gap: 8px; padding: 9px 10px 9px 14px; background: #f5f6f8; border-bottom: 1px solid #e4e7ec; cursor: move; touch-action: none; user-select: none; }
      #s3d .h b { font-size: 14px; font-weight: 600; flex: 1; min-width: 0; }
      #s3d button { font: inherit; font-size: 12.5px; font-weight: 600; color: #344054; background: #fff; border: 1px solid #d0d5dd; border-radius: 8px; min-width: 34px; height: 32px; padding: 0 6px; margin: 0; cursor: pointer; width: auto; }
      #s3d button:hover { border-color: #2563eb; color: #2563eb; }
      #s3d .view { position: relative; }
      #s3d canvas { display: block; width: 100%; height: 290px; cursor: grab; touch-action: none; background: linear-gradient(#eaf1fb, #fbfcfe 70%, #eef0f3); }
      #s3d canvas:active { cursor: grabbing; }
      #s3d .tools { display: flex; gap: 6px; padding: 8px 12px 0; } #s3d .tools button { flex: 1; }
      #s3d .msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; padding: 20px; font-size: 14px; color: #b54708; font-weight: 600; pointer-events: none; }
      #s3d .msg[hidden] { display: none; }
      #s3d .key { display: flex; flex-wrap: wrap; gap: 4px 14px; padding: 9px 14px; font-size: 12.5px; }
      #s3d .key span { display: inline-flex; align-items: center; gap: 6px; }
      #s3d .key i { width: 16px; height: 5px; border-radius: 3px; } #s3d .key i.chali { height: 10px; border-radius: 2px; border: 1px solid rgba(0,0,0,.35); } #s3d .key i.dot { width: 8px; height: 8px; border-radius: 50%; } #s3d .key i.wheel { width: 11px; height: 11px; border-radius: 50%; background: #efe3c2; border: 2px solid #7d6d45; }
      #s3d.full { inset: 0 !important; width: auto !important; max-width: none; border: 0; border-radius: 0; display: flex; flex-direction: column; background: #fff; }
      #s3d.full .h { cursor: default; padding-top: max(9px, env(safe-area-inset-top)); } #s3d.full .h b { font-size: 16px; } #s3d.full button { height: 40px; font-size: 14px; }
      #s3d.full .view { flex: 1; min-height: 0; } #s3d.full canvas { height: 100%; } #s3d.full .key { font-size: 14px; padding-bottom: max(12px, env(safe-area-inset-bottom)); }
      .see3d { display: block; width: auto; margin: 5px 0 0; padding: 5px 10px; border: 1px solid #2563eb; border-radius: 8px; background: #2563eb; color: #fff; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
      @media (max-width: 768px) { #s3d { left: 0 !important; right: 0; top: auto !important; bottom: 0; width: auto; border-radius: 14px 14px 0 0; } #s3d canvas { height: 34vh; } #s3d .h { cursor: default; } #s3d .key { padding: 7px 12px 10px; font-size: 12px; } }`;
    document.head.append(css);
    box = document.createElement('div'); box.id = 's3d'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', '3D picture');
    box.innerHTML = '<div class="h"><b></b><button type="button" data-full>⛶ Full screen</button><button type="button" data-x aria-label="Close">✕</button></div><div class="view"><canvas></canvas><div class="msg" hidden></div></div><div class="tools"><button type="button" data-v="front">Front</button><button type="button" data-v="side">Side</button><button type="button" data-v="top">Top</button><button type="button" data-v="3d">3D</button><button type="button" data-z="1.2" aria-label="Bigger">+</button><button type="button" data-z="0.83" aria-label="Smaller">−</button></div><div class="key"></div>';
    document.body.append(box); canvas = box.querySelector('canvas');
    box.querySelector('[data-x]').addEventListener('click', () => { full(false); box.hidden = true; save('tt3d', '0'); });
    box.querySelector('[data-full]').addEventListener('click', () => full(!isFull()));
    // leaving with the phone's back button or Esc
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) full(false); else draw(); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && isFull()) full(false); });
    box.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => { look(b.dataset.v); draw(); }));
    box.querySelectorAll('[data-z]').forEach(b => b.addEventListener('click', () => { zoom = Math.min(5, Math.max(0.4, zoom * b.dataset.z)); draw(); }));
    // turn it with the finger or the mouse
    let p = null; const fingers = new Map(), apart = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
    canvas.addEventListener('pointerdown', e => { p = [e.clientX, e.clientY]; fingers.set(e.pointerId, p); canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!p) return;
      if (fingers.size > 1) { if (!fingers.has(e.pointerId)) return; const was = apart(); fingers.set(e.pointerId, [e.clientX, e.clientY]); zoom = Math.min(5, Math.max(0.4, zoom * apart() / was)); return draw(); }   // two fingers: bigger or smaller
      view = view.startsWith('top') ? 'top.' : ''; yaw += (e.clientX - p[0]) * 0.01; pitch = Math.min(1.4, Math.max(-0.1, pitch + (e.clientY - p[1]) * 0.008)); p = [e.clientX, e.clientY]; fingers.set(e.pointerId, p); draw();
    });
    ['pointerup', 'pointercancel'].forEach(n => canvas.addEventListener(n, e => { fingers.delete(e.pointerId); p = [...fingers.values()][0] || null; }));
    canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.min(5, Math.max(0.4, zoom * (e.deltaY < 0 ? 1.1 : 0.91))); draw(); }, { passive: false });
    // move the window by its title
    const head = box.querySelector('.h'); let d = null;
    head.addEventListener('pointerdown', e => { if (phone() || isFull() || e.target.closest('button')) return; const r = box.getBoundingClientRect(); d = [e.clientX - r.left, e.clientY - r.top]; head.setPointerCapture(e.pointerId); });
    head.addEventListener('pointermove', e => { if (!d) return; const w = box.offsetWidth, h = box.offsetHeight; box.style.right = box.style.bottom = 'auto'; box.style.left = Math.min(innerWidth - w, Math.max(0, e.clientX - d[0])) + 'px'; box.style.top = Math.min(innerHeight - h, Math.max(0, e.clientY - d[1])) + 'px'; });
    ['pointerup', 'pointercancel'].forEach(n => head.addEventListener(n, () => { d = null; }));
    addEventListener('resize', () => { if (!box.hidden) draw(); });
  }

  // Full screen: the window fills the page, and where the browser can (not iPhone) its own bars go away too
  const isFull = () => box.classList.contains('full');
  function full(on) {
    box.classList.toggle('full', on); box.querySelector('[data-full]').textContent = on ? 'Small' : '⛶ Full screen';
    if (on && box.requestFullscreen) box.requestFullscreen().catch(() => {}); else if (!on && document.fullscreenElement === box) document.exitFullscreen().catch(() => {});
    draw();
  }

  // Top comes close to the chalis. With chalis the 3D view looks a little more from above, to see them.
  function look(v) { view = v; zoom = 1; [yaw, pitch] = { front: [0, 0.03], side: [-Math.PI / 2, 0.03], top: [-0.5, 0.75], '3d': [-0.6, scene && scene.high ? 0.42 : 0.22] }[v]; }

  function draw() {
    const W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!W) return;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = 'round';
    if (!scene) return;
    const { long, height, wide, low = 0 } = scene, [bx0, bx1, bz0, bz1] = scene.bounds, mid = [long / 2, scene.height / 2, scene.wide / 2], cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const far = Math.hypot(long, scene.height, scene.wide) * 2.4 + 12;
    const turn = ([x, y, z]) => { x -= mid[0]; y -= mid[1]; z = mid[2] - z; const a = x * cy + z * sy, b = -x * sy + z * cy; return [a, y * cp - b * sp, y * sp + b * cp]; };
    const flat = q => { const [a, b, c] = turn(q), k = far / (far - c); return [a * k, b * k, k, c]; };
    // fit the whole thing, with the person and the labels, in the window
    const edge = []; const close = view.startsWith('top'); for (const x of close ? [bx0, bx1] : [scene.left, long + 1]) for (const y of close ? [height - 2, height] : [low, height]) for (const z of [bz0, bz1]) edge.push(flat([x, y, z]));
    const lo = i => Math.min(...edge.map(e => e[i])), hi = i => Math.max(...edge.map(e => e[i]));
    const scale = Math.min((W - 70) / (hi(0) - lo(0)), (H - 62) / (hi(1) - lo(1))) * zoom, ox = W / 2 - ((hi(0) + lo(0)) / 2) * scale, oy = H / 2 - 6 + ((hi(1) + lo(1)) / 2) * scale;
    const at = q => { const [a, b, k, c] = flat(q); return [ox + a * scale, oy - b * scale, k, c]; };
    const path = (pts, close) => { g.beginPath(); pts.map(at).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
    // ground, one square is 5 ft
    if (pitch > 0.01) { const p = scene.pad; path([[scene.left - 1, low, -p], [long + p, low, -p], [long + p, low, wide + p], [scene.left - 1, low, wide + p]], true); g.fillStyle = 'rgba(120,130,150,.16)'; g.fill(); }
    const eye = [mid[0] - far * cp * sy, mid[1] + far * sp, mid[2] - far * cp * cy];
    // sizes
    const label = (q, text, dx, dy) => { const [x, y] = at(q); g.font = '600 ' + (isFull() ? 16 : 12) + 'px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(text, x + dx, y + dy); g.fillStyle = '#101828'; g.fillText(text, x + dx, y + dy); };
    if (scene.paint) { const c = { g, at, eye, scale, label, close, man: !close, person: () => person(g, at, wide / 2, scale, scene.man) }; scene.paint(c); scene.labels(c); return; }
    const thick = Math.max(0.55, Math.min(1.5, scale / 14), scale * 0.036), cut = scene.chalis.length ? scene.deck : Infinity, stubs = [];
    // what is nearer is drawn later: legs stand and ledgers lie, so only the distance on the ground counts
    const away = q => turn([q[0], mid[1], q[2]])[2];
    // the leg ends standing above the chalis are drawn apart, so that they come in front of or behind them rightly
    const list = scene.pieces.map(p => { if (p.b && p.b[1] > cut) { stubs.push({ ...p, a: [p.a[0], cut, p.a[2]] }); p = { ...p, b: [p.b[0], cut, p.b[2]] }; } const a = at(p.a), b = p.b ? at(p.b) : a; return { p, a, b, c: (away(p.a) + away(p.b || p.a)) / 2 + (p.k === 'cup' ? 0.02 : p.b ? 0 : 0.04) }; });
    scene.wheels.forEach(w => list.push({ w, c: away([w.x, 0, w.z]) - 0.01 }));
    const ground = q => at([q[0], q[1] + low, q[2]]);
    list.push({ man: true, c: away([-2.6, 0, scene.wide / 2]) }); list.sort((m, n) => m.c - n.c);
    const pipe = 4 * thick;
    const rod = (p, a, b) => {
      if (p.k === 'cup') return cup(g, at, p, pipe * a[2], scale, sp);
      const [, color, w] = KINDS[p.k];
      if (p.k.startsWith('ledger')) { const t = Math.min(0.2, (pipe * 0.85) / scale / Math.hypot(p.b[0] - p.a[0], p.b[2] - p.a[2])), mix = (m, n) => m.map((v, i) => v + (n[i] - v) * t); [a, b] = [at(mix(p.a, p.b)), at(mix(p.b, p.a))]; }   // ends in the cup
      if (!p.b) { g.beginPath(); g.arc(a[0], a[1], Math.max(1.6, 3.4 * thick * Math.min(1, 0.6 + scale / 45)), 0, 7); g.fillStyle = color; g.fill(); g.lineWidth = scale < 12 ? 0.6 : 1; g.strokeStyle = '#fff'; g.stroke(); return; }
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.strokeStyle = color; g.lineWidth = w * thick * a[2]; g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = Math.max(0.5, w * thick * 0.28); g.stroke();
    };
    const above = eye[1] > scene.deck;
    const frame = () => { for (const { p, a, b, man, w } of list) man ? person(g, ground, scene.wide / 2, scale) : w ? wheel(g, at, turn, w, scale) : rod(p, a, b); }, ends = () => stubs.forEach(p => rod(p, at(p.a), at(p.b)));
    const floor = () => { const c = q => turn([(q.x[0] + q.x[1]) / 2, q.y[0], (q.z[0] + q.z[1]) / 2])[2]; [...scene.chalis].sort((m, n) => (above ? m.layer - n.layer : n.layer - m.layer) || c(m) - c(n)).forEach(q => chali(g, at, eye, q, scale)); };
    (above ? [frame, floor, ends] : [ends, floor, frame]).forEach(f => f());
    const near = turn([0, 0, 0])[2] > turn([0, 0, scene.wide])[2] ? 0 : scene.wide, endOn = Math.abs(cy) < 0.35;
    if (close) return;
    if (!endOn && scene.bays.length <= 9) scene.bays.forEach((w, i) => label([scene.xs[i] + w / 2, low, near], w + '', 0, 17)); else if (!endOn) label([long / 2, low, near], long + ' ft', 0, 17);
    if (Math.abs(sy) > 0.35) { const x = turn([0, 0, 0])[2] > turn([long, 0, 0])[2] ? 0 : long; const n = scene.across.length, one = at([x, low, 0]), other = at([x, low, scene.wide]), side = endOn ? 0 : x ? 16 : -16;
      if (n > 1 && Math.hypot(one[0] - other[0], one[1] - other[1]) / n > 20) scene.across.forEach((w, i) => label([x, low, scene.zs[i] + w / 2], w + '', side, 17)); else label([x, low, scene.wide / 2], scene.wide + ' ft', side, 17); }
    label([long, scene.height, near], scene.height + ' ft', cy >= 0 ? 24 : -24, 4);
  }

  // One cup pair: the bottom cup is welded on and opens upwards, the loose top cup with its lug comes down on it and locks the ledgers
  // It has the colour of its cuplock, a little lighter and darker so that its shape is seen.
  // From far the cups must not look bigger than the scaffolding: an empty cup is only a thin mark (none when very small),
  // a cup with ledgers is small, and both grow to their full shape when it comes nearer
  const shade = (hex, f) => 'rgb(' + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)); }).join(',') + ')';
  function cup(g, at, p, pipe, scale, sp) {
    const color = KINDS[p.of][1], near = Math.max(0, Math.min(1, (scale - 9) / 24));
    const [x, y, z] = p.a;
    if (!p.shut && near < 0.25) {
      if (scale < 5) return;
      const [a, b] = at(p.a), r = pipe * 0.72, h = Math.max(0.9, pipe * 0.3); g.fillStyle = shade(color, -0.3); g.fillRect(a - r, b - h / 2, r * 2, h); return;
    }
    pipe *= 0.62 + 0.38 * near;
    const tall = Math.max(0.15, (pipe * 0.75) / scale), tilt = Math.max(0, Math.min(0.5, sp));
    const ring = (y0, r0, y1, r1, inside) => {
      const lo = at([x, y0, z]), hi = at([x, y1, z]);
      g.beginPath(); g.moveTo(lo[0] - r0, lo[1]); g.lineTo(hi[0] - r1, hi[1]); g.ellipse(hi[0], hi[1], r1, r1 * tilt, 0, Math.PI, 0); g.lineTo(lo[0] + r0, lo[1]); g.ellipse(lo[0], lo[1], r0, r0 * tilt, 0, 0, Math.PI); g.closePath();
      const s = g.createLinearGradient(lo[0] - Math.max(r0, r1), 0, lo[0] + Math.max(r0, r1), 0); s.addColorStop(0, shade(color, -0.15)); s.addColorStop(0.35, shade(color, 0.42)); s.addColorStop(1, shade(color, -0.3));
      g.fillStyle = s; g.fill(); g.lineWidth = 0.4 + 0.3 * near; g.strokeStyle = shade(color, -0.6); g.stroke();
      if (inside && scale > 18 && tilt > 0.1) { g.beginPath(); g.ellipse(hi[0], hi[1], r1 * 0.86, r1 * 0.86 * tilt, 0, 0, 7); g.fillStyle = shade(color, -0.6); g.fill(); g.beginPath(); g.ellipse(hi[0], hi[1], pipe * 0.5, pipe * 0.5 * tilt, 0, 0, 7); g.fillStyle = color; g.fill(); }
    };
    const lift = p.shut ? 0 : tall * 1.5;
    ring(y - tall, pipe * 0.62, y, pipe * 1.02, !p.shut);
    ring(y + lift, pipe * 1.0, y + lift + tall * 0.85, pipe * 0.72);
    if (scale > 18) { const q = at([x, y + lift + tall * 0.4, z]); g.fillStyle = shade(color, -0.4); g.fillRect(q[0] + pipe * 0.55, q[1] - pipe * 0.32, pipe * 0.62, pipe * 0.5); }   // the lug that is hit with the hammer
  }

  // A wheel jack: threaded rod with its nut (goes into the leg), square plate, fork, and the cream wheel
  function wheel(g, at, turn, { x, z, turned }, scale) {
    const R = 0.34, HALF = 0.1, axle = R - LIFT, plate = -0.55, side = 0.27, off = 0.12, fine = scale > 22;
    const d = [Math.cos(turned), Math.sin(turned)], n = [-d[1], d[0]];                     // rolling direction, and along the axle
    const pt = (f, y, s) => [x + d[0] * f + n[0] * s, y, z + d[1] * f + n[1] * s];            // f forward, s sideways
    const deep = q => turn(q)[2], fill = (pts, color, edge, w) => { g.beginPath(); pts.map(at).forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.fillStyle = color; g.fill(); if (edge) { g.lineWidth = w || 0.8; g.strokeStyle = edge; g.stroke(); } };
    const ring = (r, s, m = 24) => Array.from({ length: m }, (_, i) => pt(off + r * Math.cos((i * 2 * Math.PI) / m), axle + r * Math.sin((i * 2 * Math.PI) / m), s));
    const near = deep(pt(off, axle, 1)) > deep(pt(off, axle, -1)) ? 1 : -1, wide = HALF + 0.035;
    const cheek = s => fill([pt(-0.1, plate, s), pt(0.12, plate, s), pt(off + 0.09, axle + 0.02, s), pt(off + 0.05, axle - 0.07, s), pt(off - 0.05, axle - 0.07, s), pt(off - 0.09, axle + 0.02, s)], '#5d6875', '#2f3843');
    cheek(-near * wide);
    const a = ring(R, -HALF), b = ring(R, HALF), tread = a.map((q, i) => { const j = (i + 1) % a.length; return { q: [q, a[j], b[j], b[i]], up: Math.sin(((i + 0.5) * 2 * Math.PI) / a.length) }; });
    tread.sort((m, k) => deep(m.q[0]) + deep(m.q[2]) - deep(k.q[0]) - deep(k.q[2])).forEach(t => { const l = 66 + t.up * 14, c = 'hsl(42 38% ' + l + '%)'; fill(t.q, c, c); });
    fill(ring(R, near * HALF), '#efe3c2', '#7d6d45', fine ? 1.2 : 0.8);
    if (fine) fill(ring(R * 0.62, near * HALF), '#e2d3a8', 'rgba(110,94,56,.55)');
    cheek(near * wide);
    fill(ring(0.05, near * (wide + 0.02), 10), '#c4ccd4', '#2f3843');
    // plate, then the rod on it
    const top = plate + 0.05, corner = y => [[-side, y, -side], [side, y, -side], [side, y, side], [-side, y, side]].map(q => [x + q[0], y, z + q[2]]), up = corner(top), down = corner(plate);
    [0, 1, 2, 3].map(i => [up[i], up[(i + 1) % 4], down[(i + 1) % 4], down[i]]).sort((m, k) => deep(m[0]) + deep(m[1]) - deep(k[0]) - deep(k[1])).forEach(q => fill(q, '#6d4630', '#4b2e1e', 0.6));
    fill(up, '#8f6146', '#4b2e1e', 0.6);
    const p0 = at([x, top, z]), p1 = at([x, 0.02, z]), w = Math.max(1.6, scale * 0.12);
    const line = (color, width, dash) => { g.save(); g.lineCap = 'butt'; g.setLineDash(dash || []); g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.strokeStyle = color; g.lineWidth = width; g.stroke(); g.restore(); };
    line('#a9714c', w); if (scale > 12) line('#5a3522', w * 1.12, [Math.max(0.8, scale * 0.018), Math.max(1, scale * 0.025)]);
    fill([[-0.1, -0.17], [0.1, -0.17], [0.1, -0.09], [-0.1, -0.09]].map(([s, y]) => { const c = [turnSide(turn)[0] * s, turnSide(turn)[1] * s]; return [x + c[0], y, z + c[1]]; }), '#7a4c33', '#4b2e1e', 0.6);   // nut
  }
  // the direction on the ground that is left to right on the screen
  function turnSide(turn) { const o = turn([0, 0, 0]), a = turn([1, 0, 0])[0] - o[0], b = turn([0, 0, 1])[0] - o[0], l = Math.hypot(a, b) || 1; return [a / l, b / l]; }

  // A steel chali is a frame of square pipes: 10 long ones, 6 across on top and one more under each end, open in between
  function steelChali(g, at, eye, q, scale) {
    const [x0, x1] = q.x, [y0, y1] = q.y, [z0, z1] = q.z, h = (y1 - y0) / 3, w = z1 - z0, l = x1 - x0, long = [], over = [], under = [], fine = scale > 22;
    const pipe = Math.min(0.09, w / 14), cross = 0.12;
    for (let n = 0; n < 10; n++) { const z = z0 + 0.02 + ((w - pipe - 0.04) * n) / 9; long.push([[x0, x1], [y0 + h, y0 + 2 * h], [z, z + pipe]]); }
    for (let n = 0; n < 6; n++) { const x = x0 + ((l - cross) * n) / 5, bar = y => [[x, x + cross], [y, y + h], [z0, z1]]; over.push(bar(y0 + 2 * h)); if (n % 5 === 0) under.push(bar(y0)); }
    const face = (pts, fill) => { g.beginPath(); pts.map(at).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); if (fine) { g.lineWidth = 0.5; g.strokeStyle = 'rgba(50,60,72,.75)'; g.stroke(); } };
    // the end of a pipe is hollow
    const end = (p, dark) => { face(p, '#a5b0bc'); if (fine) { const c = [0, 1, 2].map(k => p.reduce((s, v) => s + v[k], 0) / 4); face(p.map(v => v.map((n, k) => c[k] + (n - c[k]) * 0.62)), dark); } };
    const bar = ([x, y, z], along) => {
      if (eye[0] < x[0] || eye[0] > x[1]) { const a = eye[0] < x[0] ? x[0] : x[1], p = [[a, y[0], z[0]], [a, y[1], z[0]], [a, y[1], z[1]], [a, y[0], z[1]]]; along ? end(p, '#29323d') : face(p, '#83909e'); }
      if (eye[2] < z[0] || eye[2] > z[1]) { const a = eye[2] < z[0] ? z[0] : z[1], p = [[x[0], y[0], a], [x[0], y[1], a], [x[1], y[1], a], [x[1], y[0], a]]; along ? face(p, '#77838f') : end(p, '#29323d'); }
      if (eye[1] <= y[0] || eye[1] >= y[1]) {
        const a = eye[1] >= y[1] ? y[1] : y[0], p = [[x[0], a, z[0]], [x[1], a, z[0]], [x[1], a, z[1]], [x[0], a, z[1]]], s = at(p[0]), e = at(along ? p[1] : p[3]), shine = g.createLinearGradient(s[0], s[1], e[0], e[1]);
        [[0, '#c3ccd5'], [0.25, '#eff3f6'], [0.5, '#bcc6d0'], [0.75, '#e6ebf0'], [1, '#b4bfca']].forEach(c => shine.addColorStop(...c)); face(p, shine);
      }
    };
    const gap = (v, r) => Math.abs(v - (r[0] + r[1]) / 2), far = k => (m, n) => gap(eye[k], n[k]) - gap(eye[k], m[k]);
    long.sort(far(2)); over.sort(far(0)); under.sort(far(0));
    const layers = [() => under.forEach(p => bar(p)), () => long.forEach(p => bar(p, true)), () => over.forEach(p => bar(p))];
    (eye[1] > y0 + h * 1.5 ? layers : layers.reverse()).forEach(f => f());
  }

  // One wooden chali: a thin box with wood grain. The lines are in feet on the chali itself, so they turn with it.
  function chali(g, at, eye, q, scale) {
    if (q.k === 'steel') return steelChali(g, at, eye, q, scale);
    const [x0, x1] = q.x, [y0, y1] = q.y, [z0, z1] = q.z, w = z1 - z0, l = x1 - x0;
    const face = (pts, fill) => { g.beginPath(); pts.map(at).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); g.lineWidth = 0.7; g.strokeStyle = '#6b4119'; g.stroke(); };
    const line = (pts, color, width) => { g.beginPath(); pts.map(at).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.strokeStyle = color; g.lineWidth = width; g.stroke(); };
    const px = Math.max(0.5, scale * 0.02);
    if (eye[0] < x0 || eye[0] > x1) { const x = eye[0] < x0 ? x0 : x1; face([[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], '#8f5a2a'); }
    if (eye[2] < z0 || eye[2] > z1) {
      const z = eye[2] < z0 ? z0 : z1; face([[x0, y0, z], [x0, y1, z], [x1, y1, z], [x1, y0, z]], '#a86d35');
      line([[x0, y0 + THICK * 0.5, z], [x1, y0 + THICK * 0.5, z]], 'rgba(80,42,12,.5)', px);
    }
    if (eye[1] > y0 && eye[1] < y1) return;
    const y = eye[1] >= y1 ? y1 : y0, top = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
    face(top, ['#d09a58', '#c58b49', '#d8a565'][q.seed % 3]);
    const rows = Math.max(4, Math.round(w * 8));
    for (let r = 1; r < rows; r++) {
      const z = z0 + (w * r) / rows, bend = 0.035 * Math.sin(q.seed + r * 2.3), pts = [];
      for (let i = 0; i <= 10; i++) pts.push([x0 + (l * i) / 10, y, Math.min(z1, Math.max(z0, z + bend * Math.sin(i * 0.9 + q.seed + r * 0.7)))]);
      line(pts, r % 3 ? 'rgba(112,66,24,.42)' : 'rgba(86,46,14,.62)', r % 3 ? px * 0.8 : px * 1.2);
    }
    for (let n = 0; n < 2; n++) {   // knots
      const kx = x0 + l * (0.2 + ((q.seed * 0.37 + n * 0.46) % 0.65)), kz = z0 + w * (0.3 + ((q.seed * 0.21 + n * 0.33) % 0.4));
      for (const r of [0.1, 0.055]) { const o = []; for (let i = 0; i <= 12; i++) o.push([kx + r * 1.8 * Math.cos(i * Math.PI / 6), y, kz + r * Math.sin(i * Math.PI / 6)]); line(o, 'rgba(78,40,10,.7)', px); }
    }
  }

  // Someone 5 ft 8 standing next to it, to see how big it is
  function person(g, at, z, scale, x = -2.6) {
    const pt = (dx, y) => at([x + dx, y, z]); g.strokeStyle = g.fillStyle = '#667085'; g.lineWidth = Math.max(1.4, scale * 0.36);
    const line = l => { g.beginPath(); l.forEach(([dx, y], i) => { const q = pt(dx, y); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); };
    line([[-0.35, 0], [0, 2.7], [0.35, 0]]); line([[0, 2.7], [0, 4.6]]); line([[-0.65, 2.7], [0, 4.4], [0.65, 2.7]]);
    const h = pt(0, 5.2); g.beginPath(); g.arc(h[0], h[1], Math.max(1.8, scale * 0.42), 0, 7); g.fill();
  }

  function show() {
    const s = state, head = box.querySelector('.h b'), key = box.querySelector('.key'), msg = box.querySelector('.msg'); key.textContent = '';
    const kind = s && s.kind && window.tt3dKinds[s.kind];
    scene = s && s.ready ? (kind ? kind.scene(s) : model(s)) : null;
    if (view === '3d') { const z = zoom; look('3d'); zoom = z; }
    msg.hidden = !!scene; msg.textContent = s && s.ready ? 'This size is written by hand, so it cannot be drawn.' : kind ? kind.wait : 'Write the length and height.';
    head.textContent = kind ? (s.ready ? kind.title(s) : 'Farma in 3D') : s && s.ready ? s.length + ' × ' + s.height + ' ft, breadth ' + s.breadth + ' ft' + (s.sets > 1 ? ' · ' + s.sets + ' sets' : '') : 'Scaffolding in 3D';
    if (scene && kind) kind.key(s, scene).forEach(([color, text, cls]) => { const e = document.createElement('span'), i = document.createElement('i'); if (color) { i.style.background = color; i.className = cls || ''; e.append(i); } else e.style.color = '#667085'; e.append(text); key.append(e); });
    else if (scene) {
      const count = {}; scene.pieces.forEach(p => { count[p.k] = (count[p.k] || 0) + 1; });
      for (const k in KINDS) if (count[k]) { const e = document.createElement('span'), i = document.createElement('i'); i.style.background = KINDS[k][1]; if (k === 'pin') i.className = 'dot'; e.append(i, KINDS[k][0] + ': ' + count[k]); key.append(e); }
      for (const k in CHALIS) if (s[k]) { const e = document.createElement('span'), i = document.createElement('i'), n = Math.ceil(s[k] / s.sets); i.className = 'chali'; i.style.background = CHALIS[k][1]; e.append(i, CHALIS[k][0] + ': ' + n + (s[k] % s.sets ? ' (' + s[k] + ' in all)' : '')); key.append(e); }
      if (s.wheel) { const e = document.createElement('span'), i = document.createElement('i'), n = Math.ceil(s.wheel / s.sets); i.className = 'wheel'; e.append(i, 'Wheel: ' + n + (n === scene.legs ? '' : ' for ' + scene.legs + ' legs') + (s.wheel % s.sets ? ' (' + s.wheel + ' in all)' : '')); key.append(e); }
      if (s.sets > 1) { const e = document.createElement('span'); e.style.color = '#667085'; e.textContent = 'for one set'; key.append(e); }
    }
    draw();
  }

  document.addEventListener('ttscaff', e => {
    const row = e.target, s = e.detail, place = row.querySelector('.tbar');
    let b = place.querySelector('.see3d');
    if (s.ready && !b) {
      if (!box) build();
      b = document.createElement('button'); b.type = 'button'; b.className = 'see3d'; b.textContent = 'See in 3D';
      b.addEventListener('click', () => { from = row; state = row.ttScaff; box.hidden = false; save('tt3d', '1'); show(); }); place.append(b);
    }
    if (b) b.hidden = !s.ready, b.style.display = s.ready ? '' : 'none';
    row.ttScaff = s;
    if (!box) return;
    // on a computer it opens by itself if it was open last time
    if (box.hidden && s.ready && !phone() && load('tt3d') === '1') { from = row; box.hidden = false; }
    if (!box.hidden) { from = row; state = s; show(); }
  });
  window.ttScaff3dModel = model;
})();
