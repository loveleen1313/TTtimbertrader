// "WhatsApp PDF" button on receipts and bills.
// On a computer: the small helper program (tools/whatsapp-helper) makes the PDF of this paper, copies it
// and opens the customer's chat; then only Ctrl+V and Enter are left. A website itself may not copy a PDF.
// On a phone: opens the customer's chat, as before.
// The helper opens this same page with ?pdf=1&o=…, where o says how the paper looked (Hindi, Running Bill…).
(function () {
  const $ = id => document.getElementById(id);
  const query = new URLSearchParams(location.search), realPrint = window.print;
  const holdPrint = () => { window.print = () => {}; };   // the pages open the print window by themselves on load

  if (query.get('pdf') === '1') {
    holdPrint();
    const o = query.get('o') || '';
    if (!/^\/print3\//.test(location.pathname)) {   // the challan and sale receipt: one A4 page in the PDF (printing on paper is as before)
      const fit = document.createElement('style');
      fit.textContent = '@page{size:A4;margin:10mm}@media print{body{margin:0!important;padding:0!important}.receipt{zoom:.74;max-width:none!important;width:auto!important}}';
      document.head.append(fit);
    }
    const flip = (id, want) => { const c = $(id); if (c && c.checked !== want) { c.checked = want; c.dispatchEvent(new Event('change')); } };
    addEventListener('load', () => {
      if (/h1/.test(o) && $('hindi-button')) $('hindi-button').click();
      if ($('runningBill')) flip('runningBill', /r1/.test(o));
      if ($('toggleSecurity')) flip('toggleSecurity', !/s0/.test(o));
      (o.match(/a[1-3]/g) || []).forEach(a => { const ad = $('ad' + a[1]); if (ad) ad.style.display = 'block'; });
    });
    return;
  }

  const btn = document.querySelector('button[data-wa]');
  if (!btn) return;
  const bar = $('print-button');

  // "Open print by itself": off = no print window to cancel each time. Remembered on this computer.
  const KEY = 'ttAutoPrint';
  let auto = true; try { auto = localStorage.getItem(KEY) !== '0'; } catch (e) { /* storage blocked */ }
  if (!auto) { holdPrint(); addEventListener('load', () => setTimeout(() => { window.print = realPrint; }, 0)); }
  if (bar) {
    const l = document.createElement('label'), c = document.createElement('input');
    l.className = 'switch no-print wa-auto'; c.type = 'checkbox'; c.checked = auto;
    c.addEventListener('change', () => { try { localStorage.setItem(KEY, c.checked ? '1' : '0'); } catch (e) { /* only for this page then */ } });
    l.append(c, ' Print window opens by itself'); btn.after(l);
  }

  const css = document.createElement('style');
  css.textContent = '.wa-auto{display:inline-flex;align-items:center;gap:6px;font:14px Arial,sans-serif;cursor:pointer}' +
    '.wa-tip{position:fixed;left:50%;top:76px;transform:translateX(-50%);z-index:9999;width:min(430px,calc(100vw - 24px));box-sizing:border-box;padding:16px 18px;border-radius:14px;background:#0b3d2a;color:#fff;font:15px/1.5 Arial,sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.35)}' +
    '.wa-tip b{font-size:17px}.wa-tip p{margin:6px 0 0}.wa-tip small{display:block;margin-top:10px;color:#cfe8dc;font-size:13px}.wa-tip a{color:#fff;font-weight:bold}.wa-tip button{float:right;border:0;background:none;color:#fff;font-size:20px;line-height:1;cursor:pointer;padding:0 0 8px 12px}' +
    '@media print{.wa-tip,.wa-auto{display:none!important}}';
  document.head.append(css);

  function tip(phone) {
    document.querySelectorAll('.wa-tip').forEach(t => t.remove());
    const t = document.createElement('div'); t.className = 'wa-tip'; t.setAttribute('role', 'status');
    const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', () => t.remove());
    const b = document.createElement('b'); b.textContent = 'Making the PDF…';
    const p = document.createElement('p'); p.textContent = 'When the chat opens, press Ctrl + V, check the name, then Enter.';
    const s = document.createElement('small'), a = document.createElement('a');
    a.href = 'https://wa.me/91' + phone; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open only the chat';
    s.append('Nothing opened? The WhatsApp helper is not installed on this computer. ', a);
    t.append(x, b, p, s); document.body.append(t);
    setTimeout(() => t.remove(), 25000);
  }

  btn.addEventListener('click', () => {
    const phone = String(btn.dataset.wa || '').replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(phone)) return alert('This customer has no proper mobile number. Please add it first.');
    const m = location.pathname.match(/^\/(print|print3|printsale)\/([0-9a-f]{24})\/?$/i);
    if (!m || !/Windows/.test(navigator.userAgent)) return void window.open('https://wa.me/91' + phone, '_blank', 'noopener');
    const paper = document.querySelector('.receipt');
    const look = (paper && paper.lang === 'hi' ? 'h1' : '') + ($('runningBill') && $('runningBill').checked ? 'r1' : '') + ($('toggleSecurity') && !$('toggleSecurity').checked ? 's0' : '') +
      [1, 2, 3].filter(n => { const ad = $('ad' + n); return ad && ad.style.display === 'block'; }).map(n => 'a' + n).join('');
    const no = String(btn.dataset.no || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'receipt';
    const site = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'local' : 'live';
    tip(phone);
    location.href = 'ttbill:' + [site, m[1].toLowerCase(), m[2].toLowerCase(), phone, no, look || 'x'].join('/');
  });
})();
