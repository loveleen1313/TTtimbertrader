// The house on the main page of TT Construction: a 3D model that is built stage by stage.
//   const h = house(canvas); h.floors(3); h.stage(2.5); h.turn(x)
// Stages: 0 empty plot, 1 foundation, 2 columns and slabs with scaffolding, 3 brick walls, 4 plaster, 5 windows, tiles, paint, 6 ready.
// One unit is one metre. It draws only when something changes, so a small laptop or phone stays free.
import * as T from '/vendor/three-0.160.1.module.min.js';

const W = 7, D = 10, FH = 3.1, BASE = 0.55, mix = (a, b, k) => a + (b - a) * k, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = k => 1 - Math.pow(1 - k, 3);

function brickPicture() {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 128; c.height = 64; g.fillStyle = '#ecd6cb'; g.fillRect(0, 0, 128, 64);
  const tone = ['#cf6f52', '#d87c5e', '#c5654a', '#dc8768'];
  for (let r = 0; r < 4; r++) for (let i = -1; i < 3; i++) { g.fillStyle = tone[(r * 3 + i * 5 + 7) % 4]; g.fillRect(i * 64 + (r % 2 ? 32 : 0) + 1.5, r * 16 + 1.5, 61, 13); }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function house(canvas) {
  const gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; gl.setClearColor(0, 0);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 1, 200), sun = new T.DirectionalLight('#fff3e2', 2.7);
  scene.add(new T.HemisphereLight('#ffffff', '#b05a48', 1.55), sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  const M = (color, o) => new T.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...o });
  const mat = { soil: M('#a5442f'), dig: M('#6c2115'), concrete: M('#cfc9c2'), brick: M('#ffffff', { map: brickPicture() }), plaster: M('#d9d2c9'), paint: M('#fbf8f3'), dark: M('#4b1710'), wood: M('#8a5230'), steel: M('#f6bd3a', { roughness: 0.55 }), bar: M('#3b1a13'), ply: M('#d9a566'),
    glass: M('#33454e', { roughness: 0.2, metalness: 0.3, emissive: '#ffb65c', emissiveIntensity: 0 }), rail: M('#33251f', { roughness: 0.5 }), leaf: M('#5f7f4a'), leaf2: M('#47683b'), tank: M('#211d1c', { roughness: 0.6 }), wall: M('#f0e8df'), line: M('#fff3e2') };
  const ground = new T.Mesh(new T.PlaneGeometry(90, 90), new T.ShadowMaterial({ opacity: 0.34, color: '#2c0a05' })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.32; ground.receiveShadow = true; scene.add(ground);

  const cube = new T.BoxGeometry(1, 1, 1), tube = new T.CylinderGeometry(1, 1, 1, 7);
  let root = null, parts = [], own = [], n = 3, at = 6, want = 6, angle = 0.64, wantAngle = 0.64, high = 1, size = { w: 0, h: 0 }, frame = 0, side = 0, still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- making things ----
  const shade = (m, cast = true) => { m.castShadow = cast; m.receiveShadow = true; return m; };
  // a box given by its middle on the floor (x, z), its bottom y and its size
  function box(g, mt, x, y, z, w, h, d, cast) {
    let geo = cube;
    if (mt === mat.brick) {                       // bricks keep their size on every wall
      geo = new T.BoxGeometry(1, 1, 1); own.push(geo); const uv = geo.attributes.uv, U = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
      for (let i = 0; i < 24; i++) { const s = U[i >> 2]; uv.setXY(i, uv.getX(i) * s[0] / 0.92, uv.getY(i) * s[1] / 0.6); }
    }
    const m = shade(new T.Mesh(geo, mt), cast); m.position.set(x, y + h / 2, z); m.scale.set(w, h, d); g.add(m); return m;
  }
  // a part of the house with its time: it grows up from `y` between stage a and b (and goes away between c and d)
  function part(a, b, y, how = 'grow', c, d) { const g = new T.Group(), inner = new T.Group(); inner.position.y = -y; g.position.y = y; g.add(inner); root.add(g); parts.push({ g, a, b, c, d, y, how }); return inner; }
  // many thin pipes at once
  function pipes(g, mt, list, r) {
    const m = shade(new T.InstancedMesh(tube, mt, list.length)), o = new T.Object3D(), up = new T.Vector3(0, 1, 0), a = new T.Vector3(), b = new T.Vector3(), d = new T.Vector3();
    list.forEach(([x1, y1, z1, x2, y2, z2], i) => { a.set(x1, y1, z1); b.set(x2, y2, z2); d.subVectors(b, a); o.position.copy(a).addScaledVector(d, 0.5); o.scale.set(r, d.length(), r); o.quaternion.setFromUnitVectors(up, d.normalize()); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.frustumCulled = false; g.add(m); own.push(m); return m;
  }
  // A wall along x or z with holes: holes are [from, to, bottom, top] measured along the wall
  function wall(g, mt, axis, fixed, from, to, y, h, holes, thick) {
    const put = (a, b, y0, y1) => { if (b - a < 0.02 || y1 - y0 < 0.02) return; const mid = (a + b) / 2, l = b - a; axis === 'x' ? box(g, mt, mid, y + y0, fixed, l, y1 - y0, thick) : box(g, mt, fixed, y + y0, mid, thick, y1 - y0, l); };
    let p = from; holes.forEach(([a, b, lo, hi]) => { put(p, a, 0, h); put(a, b, 0, lo); put(a, b, hi, h); p = b; }); put(p, to, 0, h);
  }

  function build() {
    if (root) { scene.remove(root); own.forEach(o => o.dispose()); own = []; }
    root = new T.Group(); parts = []; scene.add(root);
    const top = BASE + n * FH, hw = W / 2, hd = D / 2; high = top + 2.6;
    // ---- plot ----
    const plot = part(-1, 0, -0.3); box(plot, mat.soil, 0, -0.3, 0.9, W + 3, 0.3, D + 5.2, false);
    const marks = part(-1, 0, 0, 'grow', 0.75, 1), peg = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    peg.forEach(([x, z]) => box(marks, mat.line, x, 0, z, 0.12, 0.55, 0.12)); pipes(marks, mat.line, peg.map(([x, z], i) => { const [X, Z] = peg[(i + 1) % 4]; return [x, 0.42, z, X, 0.42, Z]; }), 0.022);
    // ---- foundation ----
    const cx = [-hw + 0.15, -0.15, hw - 0.15], cz = [-hd + 0.15, -1.6, 1.9, hd - 0.15], pits = part(0.02, 0.3, 0, 'grow', 0.97, 1.02);
    cx.forEach(x => cz.forEach(z => box(pits, mat.dig, x, 0, z, 1.5, 0.035, 1.5, false)));
    const feet = part(0.3, 0.55, 0.02); cx.forEach(x => cz.forEach(z => { box(feet, mat.concrete, x, 0.03, z, 1.15, 0.16, 1.15); box(feet, mat.concrete, x, 0.19, z, 0.7, 0.16, 0.7); }));
    const bars = (x, z, y, h) => [[-0.09, -0.09], [0.09, -0.09], [0.09, 0.09], [-0.09, 0.09]].map(([a, b]) => [x + a, y, z + b, x + a, y + h, z + b]);
    const all = (y, h) => cx.flatMap(x => cz.flatMap(z => bars(x, z, y, h))), first = part(0.5, 0.7, 0.3, 'grow', 1.1, 1.14); pipes(first, mat.bar, all(0.3, 1.5), 0.024);
    const plinth = part(0.72, 1, 0); box(plinth, mat.concrete, 0, 0, 0, W + 0.1, BASE, D + 0.1);
    // ---- columns, slabs, props ----
    const s = 0.96 / n;
    for (let f = 0; f < n; f++) {
      const y = BASE + f * FH, t = 1.02 + f * s, slabY = y + FH - 0.16, out = f < n ? 1.25 : 0;
      const col = part(t, t + s * 0.3, y); cx.forEach(x => cz.forEach(z => box(col, mat.concrete, x, y, z, 0.3, FH - 0.16, 0.3)));
      const prop = part(t + s * 0.25, t + s * 0.5, y, 'grow', Math.min(2.5, 2 + f * 0.12), Math.min(2.72, 2.2 + f * 0.12)), pl = []; for (let x = -hw + 0.9; x < hw; x += 1.3) for (let z = -hd + 0.9; z < hd; z += 1.35) pl.push([x, y, z, x, slabY - 0.1, z]); pipes(prop, mat.steel, pl, 0.035); box(prop, mat.ply, 0, slabY - 0.1, 0, W - 0.1, 0.06, D - 0.1);
      const slab = part(t + s * 0.5, t + s * 0.8, slabY, 'drop'); box(slab, mat.concrete, 0, slabY, 0, W + 0.12, 0.16, D + 0.12); box(slab, mat.concrete, -1.15, slabY, hd + out / 2, W - 2.3, 0.16, out);   // with the balcony
      const up = part(t + s * 0.75, t + s, slabY + 0.16, 'grow', f === n - 1 ? 3.2 : t + s * 1.05, f === n - 1 ? 3.5 : t + s * 1.3); pipes(up, mat.bar, all(slabY + 0.16, 0.95), 0.024);
    }
    // ---- scaffolding round the house: stands until the outside is painted ----
    const lift = 1.55, levels = Math.ceil((top + 0.6) / lift), ring = []; const X = hw + 1.05, Z = hd + 1.75, X2 = X + 0.9, Z2 = Z + 0.9;
    for (let x = -X; x <= X + 0.01; x += 2 * X / 4) ring.push([x, Z, 'f'], [x, Z2, 'f']); for (let z = -Z + 0.4; z <= Z + 0.01; z += (2 * Z - 0.4) / 5) ring.push([-X, z, 'l'], [-X2, z, 'l']);
    for (let l = 0; l < levels; l++) {
      const y = l * lift, a = 1.15 + l * 0.8 / levels, q = 4.9 - l * 0.55 / levels, g = part(a, a + 0.14, y, 'grow', q - 0.1, q), p = [];
      ring.forEach(([x, z]) => p.push([x, y, z, x, y + lift, z]));
      const yy = y + lift - 0.06; for (const z of [Z, Z2]) p.push([-X, yy, z, X, yy, z]); for (const x of [-X, -X2]) p.push([x, yy, -Z + 0.4, x, yy, Z]);
      for (let x = -X; x <= X + 0.01; x += 2 * X / 4) p.push([x, yy, Z, x, yy, Z2]); for (let z = -Z + 0.4; z <= Z + 0.01; z += (2 * Z - 0.4) / 5) p.push([-X, yy, z, -X2, yy, z]);
      pipes(g, mat.steel, p, 0.032); if (l % 2) { box(g, mat.ply, 0, yy + 0.03, Z + 0.45, 2 * X, 0.05, 0.66); box(g, mat.ply, -X - 0.45, yy + 0.03, 0.2, 0.66, 0.05, 2 * Z - 0.4); }
    }
    // ---- brick walls, then plaster, then paint: the same walls, each a little thicker ----
    const shell = (g, mt, f, thick) => {
      const y = BASE + f * FH, h = FH - 0.16, front = f ? hd - 0.1 : hd - 2.9;
      wall(g, mt, 'x', front, -hw, 1.4, y, h, f ? [[-3.0, -0.9, 0.05, 2.2], [-0.2, 1.0, 0.95, 2.2]] : [[-2.9, -1.0, 0.8, 2.2], [0.0, 1.1, 0.02, 2.2]], thick);
      wall(g, mt, 'x', hd + 0.12, 1.4, hw, y, h + (f < n - 1 ? 0.16 : 0), [[2.1, 2.75, 0.5, 2.9]], thick);                                              // stairs
      wall(g, mt, 'z', 1.4, f ? hd - 0.1 : hd - 2.9, hd + 0.12, y, h, [], thick);
      wall(g, mt, 'z', -hw, -hd, front, y, h, [[-3.9, -2.5, 0.9, 2.2], [-0.9, 0.2, 1.3, 2.2], ...(f ? [[2.0, 3.6, 0.9, 2.2]] : [])], thick);
      wall(g, mt, 'z', hw, -hd, hd + 0.12, y, h, [[-3.6, -2.2, 0.9, 2.2], [0.6, 2.0, 0.9, 2.2]], thick);
      wall(g, mt, 'x', -hd, -hw, hw, y, h, [[-2.4, -1.0, 0.9, 2.2], [1.0, 2.4, 0.9, 2.2]], thick);
    };
    for (let f = 0; f < n; f++) { const y = BASE + f * FH, k = 0.9 / n;
      shell(part(2.08 + f * k, 2.08 + (f + 1) * k, y, 'grow', 4.0, 4.01), mat.brick, f, 0.2);
      shell(part(3.08 + (n - 1 - f) * k, 3.08 + (n - f) * k, y, 'grow', 4.9, 4.91), mat.plaster, f, 0.24);
      shell(part(4.05 + (n - 1 - f) * k * 0.7, 4.05 + (n - f) * k * 0.7, y), mat.paint, f, 0.26); }
    // bands of the slabs and balconies are painted too; roof wall and stair room
    const roofB = part(2.9, 3.05, top, 'grow', 4.0, 4.01), roofP = part(3.05, 3.2, top), roof = (g, mt, t) => { wall(g, mt, 'x', hd - 0.05, -hw, hw, top, 0.95, [], t); wall(g, mt, 'x', -hd, -hw, hw, top, 0.95, [], t); wall(g, mt, 'z', -hw, -hd, hd, top, 0.95, [], t); wall(g, mt, 'z', hw, -hd, hd, top, 0.95, [], t); box(g, mt, 2.35, top, 2.9, 2.3, 2.2, 3.6); }; roof(roofB, mat.brick, 0.16); roof(roofP, mat.paint, 0.2);
    box(part(3.3, 3.5, top + 2.2), mat.dark, 2.35, top + 2.2, 2.9, 2.6, 0.12, 3.9);
    for (let f = 0; f < n; f++) { const y = BASE + f * FH, a = 4.35 + f * 0.5 / n, z = f ? hd - 0.1 : hd - 2.9, slabY = y + FH - 0.16;
      const g = part(a, a + 0.14, y); const pane = (ax, fx, p1, p2, lo, hi) => { const m = (p1 + p2) / 2, l = p2 - p1; if (ax === 'x') { box(g, mat.glass, m, y + lo, fx, l, hi - lo, 0.06, false); box(g, mat.rail, m, y + lo, fx + 0.02, 0.05, hi - lo, 0.09, false); } else { box(g, mat.glass, fx, y + lo, m, 0.06, hi - lo, l, false); box(g, mat.rail, fx, y + lo, m, 0.09, hi - lo, 0.05, false); } };
      if (f) { pane('x', z, -3.0, -0.9, 0.05, 2.2); pane('x', z, -0.2, 1.0, 0.95, 2.2); } else { pane('x', z, -2.9, -1.0, 0.8, 2.2); box(g, mat.wood, 0.55, y, z, 1.1, 2.2, 0.1); }
      pane('x', hd + 0.12, 2.1, 2.75, 0.5, 2.9); pane('z', -hw, -3.9, -2.5, 0.9, 2.2); pane('z', -hw, -0.9, 0.2, 1.3, 2.2); if (f) pane('z', -hw, 2.0, 3.6, 0.9, 2.2); pane('z', hw, -3.6, -2.2, 0.9, 2.2); pane('z', hw, 0.6, 2.0, 0.9, 2.2); pane('x', -hd, -2.4, -1.0, 0.9, 2.2); pane('x', -hd, 1.0, 2.4, 0.9, 2.2);
      const edge = part(a, a + 0.14, slabY, 'grow'); box(edge, mat.dark, -1.15, slabY - 0.05, hd + 1.27, W - 2.26, 0.26, 0.07); box(edge, mat.dark, -hw - 0.03, slabY - 0.05, hd + 0.62, 0.07, 0.26, 1.3);
      if (f) { const r = part(a + 0.05, a + 0.2, y), p = [], zz = hd + 1.15; for (let x = -hw + 0.05; x <= 1.15; x += 0.29) p.push([x, y, zz, x, y + 0.95, zz]); for (let q = hd; q < zz; q += 0.29) p.push([-hw + 0.05, y, q, -hw + 0.05, y + 0.95, q]); pipes(r, mat.rail, p, 0.016); pipes(r, mat.rail, [[-hw, y + 0.95, zz, 1.18, y + 0.95, zz], [-hw + 0.05, y + 0.95, hd, -hw + 0.05, y + 0.95, zz]], 0.035); } }
    // ---- ready: tank, boundary wall, gate, plants ----
    const tank = part(5.05, 5.25, top + 2.32, 'pop'), t1 = shade(new T.Mesh(tube, mat.tank)); t1.scale.set(0.62, 1.25, 0.62); t1.position.set(2.35, top + 2.95, 2.4); tank.add(t1);
    const bw = part(5.2, 5.5, 0), x0 = hw + 1.35, z0 = hd + 3.35, zb = -hd - 1.6; box(bw, mat.wall, -x0, 0, (z0 + zb) / 2, 0.18, 1.25, z0 - zb); box(bw, mat.wall, x0, 0, (z0 + zb) / 2, 0.18, 1.25, z0 - zb); box(bw, mat.wall, 2.95, 0, z0, 2 * (x0 - 2.95) + 0.18, 1.5, 0.2); box(bw, mat.wall, -x0 + 0.35, 0, z0, 0.9, 1.5, 0.2);
    const gate = part(5.45, 5.65, 0), gp = []; for (let x = -x0 + 0.95; x < 1.1; x += 0.19) gp.push([x, 0.1, z0, x, 1.3, z0]); pipes(gate, mat.rail, gp, 0.026); pipes(gate, mat.rail, [[-x0 + 0.8, 0.12, z0, 1.1, 0.12, z0], [-x0 + 0.8, 1.3, z0, 1.1, 1.3, z0]], 0.045);
    const drive = part(5.2, 5.4, 0); box(drive, mat.concrete, -1.3, 0, hd + 1.7, 5.2, 0.05, 3.2, false); box(drive, mat.concrete, 0.55, 0, hd + 0.45, 1.6, 0.28, 0.7);
    const ball = new T.IcosahedronGeometry(1, 1); own.push(ball); const tree = (x, z, s, m, k) => { const g = part(5.5 + k * 0.1, 5.8 + k * 0.1, 0, 'pop'); box(g, mat.wood, x, 0, z, 0.13 * s, 1.5 * s, 0.13 * s); [[0, 2.1, 0, 0.85], [0.42, 1.65, 0.2, 0.55], [-0.38, 1.75, -0.15, 0.6]].forEach(([a, b, c, r]) => { const l = shade(new T.Mesh(ball, m)); l.scale.setScalar(r * s); l.position.set(x + a * s, b * s, z + c * s); g.add(l); }); };
    tree(3.7, hd + 2.3, 1.15, mat.leaf, 0); tree(-x0 - 1.5, 1.2, 1.5, mat.leaf2, 1); tree(x0 + 1.5, -2.2, 1.7, mat.leaf, 2);
    const s2 = Math.max(13, high); Object.assign(sun.shadow.camera, { left: -s2, right: s2, top: s2, bottom: -s2, near: 1, far: 70 }); sun.shadow.camera.updateProjectionMatrix(); sun.position.set(-15, 24, 19); sun.target.position.set(0, high / 3, 0);
    parts.forEach(p => p.g.traverse(o => { if (o.isMesh && p.how === 'pop') o.castShadow = true; }));
  }

  // ---- showing one moment ----
  function pose(t) {
    parts.forEach(p => {
      let k = clamp((t - p.a) / (p.b - p.a)); if (p.c !== undefined) k = Math.min(k, 1 - clamp((t - p.c) / (p.d - p.c)));
      p.g.visible = k > 0.001; if (!p.g.visible) return; const e = ease(k);
      if (p.how === 'drop') { p.g.position.y = p.y + (1 - e) * 2.2; p.g.scale.set(1, 1, 1); } else if (p.how === 'pop') p.g.scale.setScalar(Math.max(0.001, e)); else p.g.scale.set(1, Math.max(0.001, e), 1);
    });
    mat.glass.emissiveIntensity = clamp((t - 5.6) / 0.4) * 0.13;
  }
  function draw() {
    const { w, h } = size; if (!w || !h) return; pose(at);
    // the house fills the free part of the picture: all of it on a phone, the right side on a computer
    const free = side ? 0.6 : 1, half = T.MathUtils.degToRad(cam.fov / 2), r = Math.max(9.6, high * 0.62 + 3.4), wide = Math.atan(Math.tan(half) * (w * free) / h);
    const dist = r / Math.sin(Math.min(half, wide)) * (side ? 0.83 : 0.8), lift = 0.3; cam.aspect = w / h; side ? cam.setViewOffset(w, h, -w * side, 0, w, h) : cam.clearViewOffset();
    cam.position.set(-Math.sin(angle) * Math.cos(lift) * dist, high * 0.42 + Math.sin(lift) * dist, Math.cos(angle) * Math.cos(lift) * dist); cam.lookAt(0, high * 0.42, 0.4); cam.updateProjectionMatrix(); gl.render(scene, cam);
  }
  function tick() {
    frame = 0; const a = Math.abs(want - at), b = Math.abs(wantAngle - angle);
    at = still || a < 0.002 ? want : at + Math.sign(want - at) * Math.min(a, Math.max(0.012, a * 0.13)); angle = still || b < 0.001 ? wantAngle : mix(angle, wantAngle, 0.14); draw();
    if (at !== want || angle !== wantAngle) ask();
  }
  const ask = () => { if (!frame && !document.hidden) frame = requestAnimationFrame(tick); };
  document.addEventListener('visibilitychange', ask);
  const fit = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; size = { w, h }; gl.setPixelRatio(Math.min(devicePixelRatio || 1, w > 900 ? 1.5 : 2)); gl.setSize(w, h, false); ask(); };
  new ResizeObserver(fit).observe(canvas); build(); fit();
  return {
    floors(k) { if (k === n) return; const more = k > n; n = k; build(); if (!still) at = more ? Math.min(at, 1.2) : Math.min(at, 2.6); ask(); },
    stage(t, now) { want = clamp(t, 0, 6); if (now) at = want; ask(); },
    turn(a) { wantAngle = a; ask(); }, side(x) { side = x; ask(); }, get now() { return at; }
  };
}
