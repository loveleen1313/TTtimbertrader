// Small helpers of the TT Construction pages (views/cn): dialogs, questions before deleting, one press saves once,
// and lines that can be added to a form.
//   data-open="dialogId" data-fill='{"name":"…"}' data-action="/…"   opens a <dialog> and fills its form
//   data-confirm="Delete …?"                                          on a form: asks first
//   <div data-rows><template>…</template></div> + data-add            adds one more line; .rm takes it away
(function () {
  document.addEventListener('submit', e => {
    const f = e.target, q = f.getAttribute('data-confirm');
    if (q && !confirm(q)) return e.preventDefault();
    setTimeout(() => { if (!e.defaultPrevented) f.querySelectorAll('button:not([type=button])').forEach(b => { b.disabled = true; }); });
  });
  addEventListener('pageshow', e => { if (e.persisted) document.querySelectorAll('form button:disabled').forEach(b => { b.disabled = false; }); });

  document.addEventListener('click', e => {
    const shut = e.target.closest('[data-close]'); if (shut) return shut.closest('dialog').close();
    if (e.target.nodeName === 'DIALOG') return e.target.close();      // a click beside the box
    const b = e.target.closest('[data-open]'), d = b && document.getElementById(b.dataset.open); if (!d) return;
    const form = d.querySelector('form'); if (form) form.reset();
    const o = b.dataset.fill ? JSON.parse(b.dataset.fill) : {};
    Object.keys(o).forEach(k => {
      d.querySelectorAll('[data-text="' + k + '"]').forEach(t => { t.textContent = o[k]; });
      d.querySelectorAll('[name="' + k + '"]').forEach(el => {
        if (el.type === 'checkbox') el.checked = !!o[k]; else if (el.type === 'radio') el.checked = el.value === String(o[k]); else el.value = o[k] == null ? '' : o[k];
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    if (b.dataset.action && form) form.action = b.dataset.action;
    d.querySelectorAll('[data-only]').forEach(x => { x.hidden = !o[x.dataset.only]; });
    d.showModal();
  });

  // Fields that belong to one choice:  <div data-if="kind=expense,customer">
  const sync = form => form.querySelectorAll('[data-if]').forEach(x => {
    const [n, v] = x.dataset.if.split('='), el = form.querySelector('[name="' + n + '"]:checked') || form.querySelector('select[name="' + n + '"]');
    x.hidden = !(el && v.split(',').includes(el.value)); x.querySelectorAll('input,select').forEach(i => { i.disabled = x.hidden; });
  });
  document.querySelectorAll('form').forEach(f => { if (f.querySelector('[data-if]')) { f.addEventListener('change', () => sync(f)); sync(f); } });

  const num = v => { const n = parseFloat(String(v).replace(/[,\s₹]/g, '')); return isFinite(n) ? n : 0; }, INR = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
  const rs = n => (n < 0 ? '−₹' : '₹') + INR.format(Math.abs(Math.round(n * 100) / 100));
  const add = (box, focus) => { const r = box.querySelector('template').content.firstElementChild.cloneNode(true); box.append(r); if (focus) r.querySelector('input,select').focus(); return r; };
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-add]'); if (a) return void add(document.getElementById(a.dataset.add), true);
    const x = e.target.closest('.rm'); if (x) { const box = x.closest('[data-rows]'); x.closest('.ln').remove(); box.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  window.cn = { num, rs, add, INR };
})();
