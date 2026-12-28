// "Share" on saved GST bills (list and open bill): WhatsApp with the PDF, the Share menu of the phone, or only the PDF.
//   <button data-share="<id>" data-no="GST/TT/0033" data-name="customer" data-phone="98…">
// WhatsApp on a Windows computer: the helper program (tools/whatsapp-helper) copies the PDF and opens the chat, like on receipts.
(function () {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  const css = el('style'); css.textContent = '.bs-back{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(16,24,40,.5);font:16px/1.45 Arial,sans-serif}' +
    '.bs-box{box-sizing:border-box;width:min(440px,100%);max-height:92vh;overflow:auto;padding:22px;border-radius:14px;background:#fff;color:#111;text-align:left}.bs-box *{box-sizing:border-box;font-family:Arial,sans-serif}' +
    '.bs-box h2{margin:0;font-size:20px;line-height:1.3}.bs-box p{margin:4px 0 0;font-size:15px;color:#444}.bs-box label{display:block;margin:16px 0 5px;font-size:15px;font-weight:bold}' +
    '.bs-box input{display:block;width:100%;height:46px;padding:0 12px;border:1px solid #98a2b3;border-radius:9px;background:#fff;color:#111;font-size:17px}' +
    '.bs-box button{display:block!important;width:100%;min-height:48px;margin:10px 0 0;padding:8px 14px;border:1px solid #c0c6d0;border-radius:9px;background:#fff;color:#111;font-size:16px;font-weight:bold;cursor:pointer}' +
    '.bs-box button.go{border-color:#0f7a4b;background:#0f7a4b;color:#fff}.bs-box button:disabled{opacity:.5;cursor:default}.bs-box button.shut{border:0;min-height:42px;font-weight:normal;text-decoration:underline}.bs-box :focus-visible{outline:3px solid #7fb2ff;outline-offset:1px}' +
    '.bs-box p.say{margin-top:12px;min-height:22px}.bs-box p.bad{color:#b42318;font-weight:bold}.bs-box p.good{color:#0b5c37;font-weight:bold}@media(max-width:600px){.bs-back{align-items:flex-end;padding:0}.bs-box{width:100%;border-radius:18px 18px 0 0;padding-bottom:calc(18px + env(safe-area-inset-bottom))}}@media print{.bs-back{display:none!important}}';
  document.head.append(css);
  const windows = /Windows/.test(navigator.userAgent) && !/Phone/.test(navigator.userAgent);

  function open(b) {
    const { share: id, no, name = '', phone = '' } = b.dataset, path = '/print/' + id, file = { it: null };
    const back = el('div', 'bs-back'), box = el('div', 'bs-box'), say = el('p', 'say', 'Making the PDF…'); say.setAttribute('role', 'status');
    const label = el('label', '', 'WhatsApp number'), num = el('input'); num.id = 'bsNum'; label.htmlFor = 'bsNum'; num.type = 'tel'; num.inputMode = 'tel'; num.maxLength = 16; num.placeholder = '10 digits'; num.value = phone; num.autocomplete = 'off';
    const wa = el('button', 'go', 'Send PDF on WhatsApp'), other = el('button', '', 'Share in another app'), save = el('button', '', 'Download PDF'), shut = el('button', 'shut', 'Close');
    const tell = (t, cls) => { say.textContent = t; say.className = 'say ' + (cls || ''); };
    box.append(el('h2', '', 'Share bill ' + no)); if (name) box.append(el('p', '', name)); box.append(label, num, wa, other, save, say, shut); back.append(box); document.body.append(back);
    back.setAttribute('role', 'dialog'); back.setAttribute('aria-modal', 'true'); back.setAttribute('aria-label', 'Share bill ' + no);
    const close = () => { back.remove(); document.removeEventListener('keydown', key); b.focus(); };
    const key = e => { if (e.key === 'Escape') close(); if (e.key === 'Tab') { const f = [...box.querySelectorAll('input,button')].filter(x => !x.disabled && !x.hidden), i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } } };
    document.addEventListener('keydown', key); back.addEventListener('pointerdown', e => { if (e.target === back) close(); }); shut.addEventListener('click', close);
    other.style.setProperty('display', 'none', 'important'); save.disabled = true; wa.disabled = !windows; (phone || !windows ? wa : num).focus();

    (async () => {
      if (!window.ttBillPdf) await new Promise((ok, no2) => { const s = el('script'); s.src = '/javascripts/bill-pdf.js'; s.onload = ok; s.onerror = () => no2(new Error('Please check the internet and try again.')); document.head.append(s); });
      file.it = await window.ttBillPdf('x', 'GST Bill ' + no.replace(/[^A-Za-z0-9]+/g, '-'), path);
      save.disabled = wa.disabled = false; if (/Making/.test(say.textContent)) tell('PDF is ready.');
      if (navigator.canShare && navigator.canShare({ files: [file.it] })) other.style.removeProperty('display');
    })().catch(e => { if (/Making/.test(say.textContent)) tell('The PDF was not made. ' + (e.message || 'Please try again.'), 'bad'); });

    const download = () => { const a = el('a'), url = URL.createObjectURL(file.it); a.href = url; a.download = file.it.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
    save.addEventListener('click', () => { download(); tell('Saved in Downloads: ' + file.it.name, 'good'); });
    other.addEventListener('click', () => navigator.share({ files: [file.it], title: file.it.name }).then(close, e => { if (e.name !== 'AbortError') tell('Sharing did not open. Please use Download PDF.', 'bad'); }));
    num.addEventListener('keydown', e => { if (e.key === 'Enter' && !wa.disabled) wa.click(); });
    wa.addEventListener('click', () => {
      const d = num.value.replace(/\D/g, ''), to = /^(91|0)?[6-9]\d{9}$/.test(d) ? d.slice(-10) : '';
      if (!to) { tell('Please write a 10 digit mobile number.', 'bad'); return num.focus(); }
      if (windows) {
        const site = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'local' : 'live';
        tell('When the chat opens, press Ctrl + V, check the name, then Enter. Nothing opened? Use Download PDF.', 'good');
        location.href = 'ttbill:' + [site, 'print', id, to, no.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20), 'x'].join('/');
      } else {
        download(); tell('PDF saved. In the chat tap the clip, then Document, then this PDF.', 'good');
        setTimeout(() => { location.href = 'https://wa.me/91' + to; }, 900);   // after the download has started
      }
    });
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-share]'); if (b) open(b); });
})();
