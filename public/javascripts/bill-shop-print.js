// "Print at shop" on receipts and bills: the paper comes out of the shop's printer, from a phone or any computer.
// Only for people who are logged in; a customer who opens a bill link does not see it.
(function () {
  const wa = document.querySelector('button[data-wa]');
  if (!wa || !window.ttBill || !window.ttBill()) return;   // also not inside the page the shop computer prints
  const get = (u, o) => fetch(u, Object.assign({ headers: { Accept: 'application/json' } }, o)).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok || r.redirected) throw Object.assign(new Error(j.error || 'Please try again.'), { code: r.status }); return j; });
  let busy = false, ready = false;

  const css = document.createElement('style');
  css.textContent = '.sp-tip{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9998;width:min(420px,calc(100vw - 24px));box-sizing:border-box;padding:14px 16px;border-radius:14px;background:#1f2a44;color:#fff;font:16px/1.45 Arial,sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.35)}' +
    '.sp-tip.ok{background:#0b3d2a}.sp-tip.bad{background:#7a1c14}.sp-tip b{display:block;font-size:17px}.sp-tip div{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.sp-tip div:empty{display:none}.sp-tip button{min-height:44px;padding:0 16px;border:1px solid rgba(255,255,255,.55);border-radius:10px;background:none;color:#fff;font:bold 15px Arial,sans-serif;cursor:pointer}' +
    '@media print{.sp-tip{display:none!important}}';
  document.head.append(css);

  let timer;
  function tip(kind, title, text, buttons) {
    clearTimeout(timer); document.querySelectorAll('.sp-tip').forEach(t => t.remove());
    const t = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'), d = document.createElement('div');
    t.className = 'sp-tip ' + kind; t.setAttribute('role', 'status'); b.textContent = title; s.textContent = text || '';
    (buttons || []).concat(kind ? [['Close', () => {}]] : []).forEach(([l, f]) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = l; x.addEventListener('click', () => { t.remove(); f(); }); d.append(x); });
    t.append(b, s, d); document.body.append(t);
    if (kind === 'ok') timer = setTimeout(() => t.remove(), 15000);
  }

  async function print() {
    if (busy) return; busy = true; btn.disabled = true;
    const again = l => [[l, print]];
    try {
      tip('', 'Sending to the shop…');
      const b = window.ttBill(), { job } = await get('/shopprint/send', { method: 'POST', body: new URLSearchParams(b) });
      for (let lost = 0, end = Date.now() + 180000; ;) {
        await new Promise(r => setTimeout(r, 900));
        let j; try { j = await get('/shopprint/job/' + job); lost = 0; } catch (e) { if (++lost > 8) throw new Error('No internet. The page may still print; please ask at the shop before you press again.'); continue; }
        if (j.state === 'printing') tip('', 'Printing at the shop…');
        if (j.state === 'done') { tip('ok', 'Printed at the shop ✓', '', again('Print one more')); return; }
        if (j.state === 'failed') throw new Error(j.bad);
        if (Date.now() > end) throw new Error('This took too long. Please look at the printer before you press again.');
      }
    } catch (e) { tip('bad', 'Not printed', e.message, again('Try again')); }
    finally { busy = false; btn.disabled = false; }
  }

  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'styled-button no-print'; btn.id = 'shopPrint'; btn.textContent = 'Print at shop';
  btn.addEventListener('click', () => (ready ? print() : (location.href = '/shopprint')));
  get('/shopprint/status.json').then(s => { ready = s.ready; btn.title = s.ready ? 'Comes out of ' + (s.printer || 'the printer') + ' at the shop' : 'Set up first'; wa.after(btn); }).catch(() => {});
})();
