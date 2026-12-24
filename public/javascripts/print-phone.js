// On a phone or tablet the print window opens only when Print is pressed (these pages open it by themselves on a computer).
// For the pages without bill-whatsapp.js, which does the same for the others.
(function () {
  window.ttPhone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (!window.ttPhone) return;
  const real = window.print; window.print = () => {};
  addEventListener('load', () => setTimeout(() => { window.print = real; }, 0));
})();
