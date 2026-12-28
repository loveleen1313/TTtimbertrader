// Quotation on paper: one full A5 page. The words are made as big as one page allows (a short quotation is not lost on the
// paper, a longer one still fits). Too long even with small words: it goes on to a second page.
// With ?pdf=1 (Print at shop, WhatsApp PDF) the same page is made on A4, which has the same shape; TT Print makes it smaller.
(function () {
  const paper = document.querySelector('.receipt'); if (!paper) return;
  const A4 = new URLSearchParams(location.search).get('pdf') === '1', MM = 96 / 25.4, HIGH = 209 * MM * 0.985;   // a line may break a little differently on the real paper
  const sheet = document.createElement('style'); document.head.append(sheet);
  let long = false;

  function fit() {
    paper.style.zoom = ''; paper.style.minHeight = '0';
    let k = 1.32;
    for (; k > 0.75; k -= 0.02) { paper.style.setProperty('--k', k.toFixed(2)); if (paper.offsetHeight <= HIGH && paper.scrollWidth <= paper.clientWidth + 1) break; }
    long = k <= 0.75; if (long) paper.style.setProperty('--k', '0.95');
    paper.style.minHeight = '';
    sheet.textContent = '@page{size:' + (A4 ? 'A4' : 'A5 portrait') + ';margin:' + (long ? (A4 ? '11mm 0' : '8mm 0') : '0') + '}@media print{.receipt{zoom:' + (A4 ? 1.414 : 1) + '!important;' + (long ? 'min-height:0!important;padding-top:0!important;padding-bottom:0!important' : 'min-height:0!important;height:208.5mm') + '}}';
    if (!A4) paper.style.zoom = Math.min(1.3, (document.documentElement.clientWidth - (innerWidth > 600 ? 28 : 0)) / (148 * MM)).toFixed(3);   // as big as the screen allows
  }
  // for the PDF a phone makes (bill-pdf.js puts its own margin around it)
  window.ttPaper = { fit, screen: () => { fit(); return { width: 148 * MM, css: '.receipt{zoom:1!important;margin:0!important;box-shadow:none!important;padding:2mm 4mm!important;min-height:' + (long ? 0 : 201) + 'mm!important}' }; } };
  fit(); addEventListener('load', fit); addEventListener('beforeprint', fit); addEventListener('resize', fit);
  const b = document.getElementById('qPrint'); if (b) b.addEventListener('click', () => window.print());
})();
