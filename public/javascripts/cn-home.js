// Main page of TT Construction: the price (rates from the rate list) and the house that is built while the page is scrolled.
const D = JSON.parse(document.getElementById('homeData').textContent), $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const INR = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }), n2 = x => String(Math.round(x * 100) / 100), rs = x => '₹' + INR.format(x), big = x => (x >= 1e7 ? '₹' + n2(x / 1e7) + ' crore' : x >= 1e5 ? '₹' + n2(x / 1e5) + ' lakh' : rs(x));
const form = $('#calc'), area = form.area, FL = D.floors; let model = null;

function price() {
  const p = D.packages.find(x => x.key === form.type.value), n = +form.floors.value, a = +area.value;
  return { p, n, a, each: Array.from({ length: n }, (x, i) => a * p.rates[Math.min(i, p.rates.length - 1)]), get total() { return this.each.reduce((s, x) => s + x, 0); } };
}
function show() {
  const q = price(), t = q.total;
  $('#price').textContent = big(t); $('#areaNow').textContent = INR.format(q.a) + ' sq ft'; area.style.setProperty('--at', (q.a - area.min) / (area.max - area.min) * 100 + '%');
  $('#priceMore').textContent = INR.format(q.a * q.n) + ' sq ft in all, about ' + rs(Math.round(t / (q.a * q.n))) + ' a sq ft, without GST. ' + q.p.what + '.';
  $('#need').textContent = 'A house this big takes about ' + D.need.map(([name, k]) => INR.format(Math.round(k * q.a * q.n / 1000 / 10) * 10) + ' ' + name).join(', ').replace(/, ([^,]*)$/, ' and $1') + '.';
  $('#make').href = '/construction/estimate/new?type=' + q.p.key + '&area=' + q.a + '&floors=' + q.n;
  $$('[data-part]').forEach(e => { const k = +e.dataset.part; e.textContent = big(Math.round(t * k / 100)); });
  $$('#gaj button').forEach(b => b.setAttribute('aria-pressed', String(+b.value === q.a)));
  if (model) model.floors(q.n);
}
form.addEventListener('input', show); form.addEventListener('submit', e => e.preventDefault());
$('#gaj').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { area.value = b.value; show(); } });

// ---- scrolling: which stage is on the screen now ----
const steps = $$('.step'), view = $('.view'), stages = steps.map(s => +s.dataset.stage), phone = matchMedia('(max-width: 900px)');
let drag = 0, base = 0.64;
function follow() {
  // the reading line: middle of the screen; on a phone the middle of the part below the house
  const low = phone.matches ? view.getBoundingClientRect().height + 58 : 0, line = (low + innerHeight) / 2, mid = steps.map(s => { const r = s.getBoundingClientRect(); return r.top + r.height / 2; });
  let t = 6, i = -1;
  if (mid[0] - line < innerHeight * 0.85) {                                   // from the ready house back to the empty plot
    if (mid[0] > line) t = 6 * Math.max(0, (mid[0] - line) / (innerHeight * 0.85) - 0.12) / 0.88 + 0;
    else { i = mid.findIndex((m, k) => m <= line && (k === mid.length - 1 || mid[k + 1] > line)); const a = mid[i], b = mid[i + 1]; t = b === undefined ? 6 : stages[i] + (stages[i + 1] - stages[i]) * Math.min(1, Math.max(0, ((line - a) / (b - a) - 0.15) / 0.7)); }
  }
  const near = mid.reduce((b, m, k) => (Math.abs(m - line) < Math.abs(mid[b] - line) ? k : b), 0); steps.forEach((s, k) => s.classList.toggle('on', k === near && mid[0] - line < innerHeight * 0.4));
  base = 0.64 - (t < 6 ? 0.34 * (1 - t / 6) : 0); if (model) { model.stage(t); model.turn(base + drag); }
}
let asked = false; addEventListener('scroll', () => { if (!asked) { asked = true; requestAnimationFrame(() => { asked = false; follow(); }); } }, { passive: true });

// ---- the 3D house: loaded after the page is readable; without it the picture stays ----
const canvas = $('#house');
import('/javascripts/cn-house.js').then(({ house }) => {
  model = house(canvas); window.ttHouse = model; const sides = () => model.side(phone.matches ? 0 : 0.2); sides(); phone.addEventListener('change', sides);
  model.floors(+form.floors.value); follow();
  if (scrollY < 200 && !matchMedia('(prefers-reduced-motion: reduce)').matches) { model.stage(0, true); model.stage(6); }      // first look: the house is built once
  view.classList.add('live');
  let x0 = null, d0 = 0; canvas.addEventListener('pointerdown', e => { x0 = e.clientX; d0 = drag; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (x0 === null) return; drag = d0 - (e.clientX - x0) * 0.008; model.turn(base + drag); });
  ['pointerup', 'pointercancel'].forEach(n => canvas.addEventListener(n, () => { x0 = null; }));
}).catch(e => { console.warn('3D house:', e.message); view.classList.add('flat'); });
addEventListener('pageshow', show); show();
