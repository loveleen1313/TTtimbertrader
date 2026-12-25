// Godown and transport slip (views/godownslip.ejs): one A5 page, item letters as big as the page allows.
// With ?pdf=1 (Print at shop, WhatsApp) the same page is made on A4, which has the same shape.
(function () {
  const paper = document.querySelector('.receipt'), items = paper.querySelector('.items'), n = items.children.length;
  const A4 = new URLSearchParams(location.search).get('pdf') === '1', MM = 96 / 25.4, W = 540;
  const PAGE = A4 ? { size: 'A4', margin: 8.5, w: 193 * MM, h: 280 * MM } : { size: 'A5 portrait', margin: 6, w: 136 * MM, h: 198 * MM };
  const H = Math.floor(PAGE.h * W / PAGE.w * 0.98), sheet = document.createElement('style'), test = document.createElement('style'); document.head.append(sheet);

  // Somebody set a scale in the print window (101%…130%): the paper is made that much smaller again, so it stays one page
  const steps = (sel, zoom) => Array.from({ length: 30 }, (_, i) => '@media print and (max-width:' + (PAGE.w / (1 + i / 100) - 1.5).toFixed(1) + 'px),print and (max-height:' + (PAGE.h / (1 + i / 100) - 0.5).toFixed(1) + 'px){' + sel + '{zoom:' + (zoom / (1.05 + i / 100)).toFixed(4) + '}}').join('');
  const high = () => { const r = paper.getBoundingClientRect(); return r.height * W / (r.width || W); };   // measured as it is printed: small letters round up
  const set = (size, cols) => { paper.style.setProperty('--s', size + 'px'); items.style.gridTemplateColumns = 'repeat(' + cols + ',minmax(0,1fr))'; items.style.gridTemplateRows = 'repeat(' + Math.ceil(n / cols) + ',auto)'; };
  function fit(real) {   // real false: for the PDF a phone makes, which is not made smaller
    const at = [scrollX, scrollY]; document.head.append(test);
    test.textContent = '.receipt{width:' + W + 'px!important;max-width:none!important;min-height:0!important' + (real === false ? '' : ';zoom:' + (PAGE.w / W).toFixed(4)) + '}.top{flex-wrap:nowrap!important}';
    const best = (cols, from) => { for (let s = from; s >= 11; s--) { set(s, cols); if (high() <= H) return s; } return 0; };
    try {   // two columns only when one would make the letters small
      const pick = () => { const one = best(1, 30), two = one < 18 ? best(2, 21) : 0; return two > one ? [two, 2] : [one, 1]; };
      paper.classList.remove('tight'); let b = pick(); if (b[0] < 16) { paper.classList.add('tight'); b = pick(); }
      set(b[0] || 13, b[1]);
    } finally { test.remove(); scrollTo(...at); }
    sheet.textContent = '@page{size:' + PAGE.size + ';margin:' + PAGE.margin + 'mm}@media print{html,body{margin:0!important;padding:0!important;background:#fff!important}.no-print,button{display:none!important}' +
      '.receipt{width:' + W + 'px!important;max-width:none!important;min-height:' + H + 'px!important;margin:0!important;zoom:' + (PAGE.w / W).toFixed(4) + '}.top{flex-wrap:nowrap!important}.it,.foot,.go{break-inside:avoid}}' + steps('.receipt', PAGE.w / W);
  }
  window.ttPaper = { fit, screen: () => { fit(false); return { width: W, css: '.receipt{width:' + W + 'px!important;max-width:none!important;min-height:' + H + 'px!important;margin:0!important}.top{flex-wrap:nowrap!important}' }; } };
  addEventListener('beforeprint', fit); addEventListener('load', fit); fit();

  // Hindi or English: the last choice for slips is remembered on this device
  const hi = document.getElementById('hindi-button'), KEY = 'tt.slipHindi';
  if (!hi || A4) return;
  hi.addEventListener('click', () => { fit(); try { localStorage.setItem(KEY, paper.lang === 'hi' ? '1' : '0'); } catch (e) { /* only this time */ } });
  let want = ''; try { want = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
  if (want === '1') hi.click();
})();
