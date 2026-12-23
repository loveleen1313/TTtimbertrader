// "WhatsApp PDF" button on receipts and bills.
// On a computer: the small helper program (tools/whatsapp-helper) makes the PDF of this paper, copies it
// and opens the customer's chat; then only Ctrl+V and Enter are left. A website itself may not copy a PDF.
// On a phone: makes the PDF in the browser (bill-pdf.js) and opens the phone's Share menu, or saves it and opens the chat.
// The helper opens this same page with ?pdf=1&o=…, where o says how the paper looked (Hindi, Running Bill…).
(function () {
  const $ = id => document.getElementById(id);
  const query = new URLSearchParams(location.search), realPrint = window.print;
  const holdPrint = () => { window.print = () => {}; };   // the pages open the print window by themselves on load

  if (query.get('pdf') === '1') {
    holdPrint(); let fit = null;
    const o = query.get('o') || '';
    if (!/^\/print3\//.test(location.pathname)) {   // the challan and sale receipt: one A4 page in the PDF (printing on paper is as before)
      fit = document.createElement('style');
      fit.textContent = '@page{size:A4;margin:10mm}@media print{body{margin:0!important;padding:0!important}.receipt{zoom:.74;margin:0!important;max-width:none!important;width:auto!important}}';
      document.head.append(fit);
    }
    const flip = (id, want) => { const c = $(id); if (c && c.checked !== want) { c.checked = want; c.dispatchEvent(new Event('change')); } };
    addEventListener('load', () => {
      if (/h1/.test(o) && $('hindi-button')) $('hindi-button').click();
      if ($('runningBill')) flip('runningBill', /r1/.test(o));
      if ($('toggleSecurity')) flip('toggleSecurity', !/s0/.test(o));
      (o.match(/a[1-3]/g) || []).forEach(a => { const ad = $('ad' + a[1]); if (ad) ad.style.display = 'block'; });
      // A little too long for one page: made smaller, not a second sheet for two lines (page: 718 x 1047 px inside the margins)
      const paper = fit && document.querySelector('.receipt');
      if (paper) {
        document.querySelectorAll('link[href*="bill-phone"]').forEach(l => { l.disabled = true; });   // paper, not a phone, also when Chrome's hidden window is narrow
        const was = paper.style.cssText; paper.style.cssText += ';max-width:none!important;width:970px!important';
        const over = paper.offsetHeight * 0.74 / 990; paper.style.cssText = was;
        if (over > 1 && over <= 1.3) fit.textContent = fit.textContent.replace('zoom:.74', 'zoom:' + (0.74 / over).toFixed(3));
      }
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
    '.wa-sheet{position:fixed;inset:0;z-index:9999;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.5);font:16px/1.45 Arial,sans-serif}' +
    '.wa-sheet>div{width:100%;max-width:520px;box-sizing:border-box;max-height:92vh;overflow:auto;padding:20px 18px calc(20px + env(safe-area-inset-bottom));border-radius:20px 20px 0 0;background:#fff;color:#111}' +
    '.wa-sheet h2{margin:0 0 2px;font-size:20px}.wa-sheet p{margin:4px 0 14px;color:#444;font-size:15px}.wa-sheet p.bad{color:#b42318;font-weight:bold}' +
    '.wa-sheet button{display:block;width:100%;box-sizing:border-box;min-height:52px;margin:0;padding:10px 14px;border-radius:12px;border:1px solid #c9ccd4;background:#fff;color:#111;font:bold 16px/1.3 Arial,sans-serif;text-align:center}' +
    '.wa-sheet button.go{border-color:#0f7a4b;background:#0f7a4b;color:#fff}.wa-sheet button:disabled{opacity:.5}.wa-sheet button.no{border:0;min-height:44px;color:#444}' +
    '@media print{.wa-tip,.wa-auto,.wa-sheet{display:none!important}}';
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

  // Phone: make the PDF, then share it, or save it and open the chat (for a number that is not in the contacts)
  function sheet(phone, look, no) {
    document.querySelectorAll('.wa-sheet').forEach(s => s.remove());
    const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; if (tag === 'button') e.type = 'button'; return e; };
    const back = el('div', '', 'wa-sheet'), box = el('div'), title = el('h2', 'Making the PDF…'), say = el('p', 'This takes a few seconds.');
    const share = el('button', 'Share PDF', 'go'), chat = el('button', 'Save PDF and open the chat'), no1 = el('p'), no2 = el('p'), shut = el('button', 'Close', 'no');
    back.setAttribute('role', 'dialog'); back.setAttribute('aria-label', 'Send the PDF on WhatsApp');
    no1.textContent = 'Customer saved in your phone: choose WhatsApp, then the customer.';
    no2.textContent = 'Number not saved: in the chat tap the clip, then Document, then this PDF.';
    const close = () => back.remove(); let file = null;
    shut.addEventListener('click', close); back.addEventListener('click', e => { if (e.target === back) close(); });
    share.disabled = chat.disabled = true;
    box.append(title, say, share, no1, chat, no2, shut); back.append(box); document.body.append(back);
    const bad = m => { title.textContent = 'The PDF was not made'; say.textContent = m; say.className = 'bad'; };

    (async () => {
      if (!window.ttBillPdf) await new Promise((ok, fail) => { const s = document.createElement('script'); s.src = '/javascripts/bill-pdf.js'; s.onload = ok; s.onerror = () => fail(new Error('Please check the internet and try again.')); document.head.append(s); });
      file = await window.ttBillPdf(look, 'TT Receipt ' + no);
      const can = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      title.textContent = 'PDF is ready'; say.textContent = file.name;
      share.disabled = !can; chat.disabled = false;
      if (!can) { share.remove(); no1.remove(); chat.className = 'go'; }
    })().catch(e => bad(e.message || 'Please try again.'));

    share.addEventListener('click', async () => {
      try { await navigator.share({ files: [file], title: file.name }); close(); }
      catch (e) { if (e.name !== 'AbortError') { say.textContent = 'Sharing did not open. Please use the button below.'; say.className = 'bad'; } }   // AbortError: closed by the person
    });
    chat.addEventListener('click', () => {
      const a = document.createElement('a'), url = URL.createObjectURL(file);
      a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setTimeout(() => { location.href = 'https://wa.me/91' + phone; }, 900);   // after the download has started
    });
  }

  // Page, number and look of this paper; also used by "Print at shop" (bill-shop-print.js)
  window.ttBill = () => {
    const m = location.pathname.match(/^\/(print|print3|printsale)\/([0-9a-f]{24})\/?$/i); if (!m) return null;
    const paper = document.querySelector('.receipt');
    const look = (paper && paper.lang === 'hi' ? 'h1' : '') + ($('runningBill') && $('runningBill').checked ? 'r1' : '') + ($('toggleSecurity') && !$('toggleSecurity').checked ? 's0' : '') +
      [1, 2, 3].filter(n => { const ad = $('ad' + n); return ad && ad.style.display === 'block'; }).map(n => 'a' + n).join('');
    return { page: m[1].toLowerCase(), id: m[2].toLowerCase(), look: look || 'x', no: String(btn.dataset.no || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'receipt' };
  };

  btn.addEventListener('click', () => {
    const phone = String(btn.dataset.wa || '').replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(phone)) return alert('This customer has no proper mobile number. Please add it first.');
    const b = window.ttBill();
    if (!b) return void window.open('https://wa.me/91' + phone, '_blank', 'noopener');
    if (!/Windows/.test(navigator.userAgent)) return sheet(phone, b.look, b.no);
    const site = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'local' : 'live';
    tip(phone);
    location.href = 'ttbill:' + [site, b.page, b.id, phone, b.no, b.look].join('/');
  });
})();
