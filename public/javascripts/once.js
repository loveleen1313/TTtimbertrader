// Stop a form being sent twice by a double click or an impatient second tap:
// once a form is on its way, its buttons are locked and show "Saving…".
(function () {
  document.querySelectorAll('form[method="post"], form[method="POST"]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (form.dataset.sending === '1') { e.preventDefault(); return; }
      // Let other handlers run first (e.g. "Are you sure?" boxes that may cancel)
      setTimeout(function () {
        if (e.defaultPrevented) return;
        form.dataset.sending = '1';
        form.querySelectorAll('button[type="submit"], button:not([type])').forEach(function (b) {
          b.disabled = true;
          if (!b.querySelector('i') || b.textContent.trim()) b.dataset.label = b.innerHTML;
          if (b.textContent.trim()) b.textContent = 'Saving…';
        });
      }, 0);
    });
  });
  // Coming back with the browser's Back button: unlock again
  window.addEventListener('pageshow', function (ev) {
    if (!ev.persisted) return;
    document.querySelectorAll('form[data-sending="1"]').forEach(function (form) {
      form.dataset.sending = '';
      form.querySelectorAll('button[disabled]').forEach(function (b) { b.disabled = false; if (b.dataset.label) b.innerHTML = b.dataset.label; });
    });
  });
})();
