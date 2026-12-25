// Challan, bill, joint bill and sale receipt on paper: one full page, nothing to set in the print window.
// The page says its own size and margin (the shop prints on A5), and the letters are made as big as one page allows:
// a short bill does not leave half of the paper empty, a little too long one still fits on one sheet.
// With ?pdf=1 (Print at shop, WhatsApp PDF) the same page is made on A4, which has the same shape; TT Print makes it smaller.
(function () {
  const paper = document.querySelector('.receipt'); if (!paper) return;
  const A4 = new URLSearchParams(location.search).get('pdf') === '1', MM = 96 / 25.4;
  const PAGE = A4 ? { size: 'A4', margin: 8.5, w: 193 * MM, h: 280 * MM } : { size: 'A5 portrait', margin: 6, w: 136 * MM, h: 198 * MM };
  // How wide the paper is laid out, before it is made smaller to the real one: less wide = bigger letters.
  //   big: as big as it may get    usual: when it needs more than one page    small: still readable, to stay on one page
  const BILL = !!document.getElementById('billToggle'), WIDE = BILL ? { big: 540, usual: 720, small: 930 } : { big: 740, usual: 920, small: 1220 };
  const ROW = BILL ? 6 : 10, AIR = 12;   // space above and below the words of a table row, and how much it may grow

  // The paper at one width. air: extra space in rows and between the parts; tall: the height of a full page
  const rules = (width, air, tall) => '.receipt{box-sizing:border-box!important;max-width:none!important;margin:0!important;overflow:visible!important;padding:' + (BILL ? '14px 16px' : '16px 18px') + '!important;' + (width ? 'width:' + width + 'px!important;' : 'width:auto!important;') +
      (tall ? 'display:flex!important;flex-direction:column;min-height:' + tall + 'px;' : '') + '}' +
    (tall ? '.receipt>*{flex:none}.receipt>hr{width:100%;margin-left:0;margin-right:0}.receipt>.flex{margin-top:auto!important;padding-top:' + (10 + air) + 'px}' : '') +
    '.receipt :is(th,td){padding-top:' + (ROW + air) + 'px!important;padding-bottom:' + (ROW + air) + 'px!important}' +
    '.receipt :is(tbody,tfoot) td:last-child:not(:first-child){white-space:nowrap}' +
    '.ad-container{box-sizing:border-box;max-width:none;margin:10px 0 0!important;' + (width ? 'width:' + width + 'px' : '') + '}' +
    '.receipt .sign{margin-top:' + (46 + air) + 'px}.receipt .info{justify-content:space-between;gap:20px}' +
    (BILL ? '.receipt .info{margin:' + (12 + air) + 'px 0 ' + (4 + air) + 'px}.receipt thead th{white-space:normal}.receipt :is(tbody,tfoot) td:nth-child(n+5),.receipt #securitySection h3{white-space:nowrap}'
      : '.receipt .serialinfo{margin-left:0}.receipt .checc{margin-left:auto;padding-left:24px;white-space:nowrap}.receipt .info p{margin:' + (8 + air) + 'px 0}');

  const HIDE = 'button,.no-print,.print-hidden,.toolbar,body>div:not(.receipt):not(.ad-container){display:none!important}';
  const sheet = document.createElement('style'), test = document.createElement('style'); document.head.append(sheet);
  const ads = [...document.querySelectorAll('.ad-container')];   // printed under the challan when switched on
  let now = null, alone = false;   // alone: only the paper, without the adverts

  // Somebody set a scale in the print window (101%…130%): the paper is made that much smaller again, so it stays one page
  const steps = (sel, zoom) => Array.from({ length: 30 }, (_, i) => '@media print and (max-width:' + (PAGE.w / (1 + i / 100) - 1.5).toFixed(1) + 'px),print and (max-height:' + (PAGE.h / (1 + i / 100) - 0.5).toFixed(1) + 'px){' + sel + '{zoom:' + (zoom / (1.05 + i / 100)).toFixed(4) + '}}').join('');

  function fit() {
    const phone = [...document.querySelectorAll('link[href*="bill-phone"]')], at = [scrollX, scrollY];
    phone.forEach(l => { l.disabled = true; }); document.head.append(test);
    const need = (w, air, tall) => { test.textContent = HIDE + rules(w, air, tall ? 1 : 0) + (alone ? '' : '.receipt,.ad-container{zoom:' + (PAGE.w / w).toFixed(4) + '}'); return high(paper, w) + adsHigh(w); };
    // Measured as small as it is printed: small letters round up, so lines take up to 3% more height than at full size
    const high = (e, w) => { const r = e.getBoundingClientRect(); return r.height * w / (paper.getBoundingClientRect().width || w); };
    const adsHigh = w => alone ? 0 : ads.reduce((n, a) => n + (a.offsetHeight ? high(a, w) + 10 : 0), 0);
    // 2.5% (a bill 3.5%) is kept free: a line may break a little differently on the real paper
    const room = w => Math.floor(PAGE.h * w / PAGE.w * (BILL ? 0.965 : 0.975)), wide = () => paper.scrollWidth > paper.clientWidth + 1 || [...paper.querySelectorAll('table,.info,.flex,.header1')].some(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > paper.getBoundingClientRect().right - 8);
    const ok = (w, air) => need(w, air, true) <= room(w) && !wide();
    let width = WIDE.big, air = 0;
    try {
      while (width <= WIDE.small && !ok(width, 0)) width += 20;
      if (width > WIDE.small) now = { width: WIDE.usual, air: 0, tall: 0 };
      else { while (air < AIR && ok(width, air + 1)) air++; now = { width, air, tall: (need(width, air, true), Math.floor(room(width) - adsHigh(width))) }; }
    } finally { test.remove(); phone.forEach(l => { l.disabled = false; }); scrollTo(...at); }
    sheet.textContent = '@page{size:' + PAGE.size + ';margin:' + PAGE.margin + 'mm}@media print{html,body{margin:0!important;padding:0!important;min-width:0!important}.receipt,.ad-container{zoom:' + (PAGE.w / now.width).toFixed(4) + '}' + HIDE + rules(0, now.air, now.tall) + '}' + steps('.receipt,.ad-container', PAGE.w / now.width);
    return now;
  }
  window.ttPaper = { fit, get now() { return now; }, screen: () => { alone = true; const n = fit(); alone = false; return { width: n.width, css: rules(n.width, n.air, n.tall) }; } };   // screen: for the PDF a phone makes (bill-pdf.js)
  addEventListener('beforeprint', fit);
  addEventListener('load', () => { fit(); document.addEventListener('bill-changed', fit); });
})();
