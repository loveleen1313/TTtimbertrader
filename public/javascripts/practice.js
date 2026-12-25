// Practice copy only (routes/practiceMode.js adds it to every page): the orange mark, "Start fresh",
// and no WhatsApp message or call to a real customer.
(function () {
  if (window.ttPractice) return; window.ttPractice = true;
  const make = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html || ''; document.documentElement.append(d); return d; };
  make('tt-prac-frame'); make('tt-prac-mark', '<span>PRACTICE</span>');
  const bar = make('tt-prac', '<div class="tt-prac-box" role="status" hidden><p></p><button type="button"></button></div><button type="button" aria-expanded="false">PRACTICE</button>');
  const box = bar.firstChild, text = box.querySelector('p'), fresh = box.querySelector('button'), tab = bar.lastChild;
  const show = (on, words, canFresh) => { box.hidden = !on; tab.setAttribute('aria-expanded', on); if (words) text.textContent = words; fresh.hidden = !canFresh; fresh.style.display = canFresh ? '' : 'none'; sure = false; fresh.textContent = 'Start fresh'; };
  let sure = false, timer;
  document.title = 'PRACTICE · ' + document.title;

  tab.addEventListener('click', () => { clearTimeout(timer); show(box.hidden, 'This is a practice copy. Add, change or delete anything: the real data is safe. WhatsApp, calls and Print at shop are off here.', location.pathname !== '/login' && location.pathname !== '/'); });
  fresh.addEventListener('click', async () => {
    if (!sure) { sure = true; fresh.textContent = 'Yes, remove my practice work'; return; }
    fresh.disabled = true; text.textContent = 'Making a new copy from the last backup. Please wait, this page opens again by itself.';
    try {
      const r = await fetch('/practice/fresh', { method: 'POST' });
      if (!r.ok) throw new Error((await r.json()).error);
      await new Promise(ok => setTimeout(ok, 3000));
      for (let n = 0; n < 100; n++) { if (await fetch('/version', { cache: 'no-store' }).then(v => v.ok, () => false)) return location.assign('/ttdashboard'); await new Promise(ok => setTimeout(ok, 2000)); }
      text.textContent = 'It did not start again. Please look at the Practice window on the laptop.';
    } catch (e) { fresh.disabled = false; text.textContent = 'Did not work: ' + e.message; }
  });

  const out = v => /wa\.me|whatsapp|^\s*tel:|^\s*sms:|^\s*mailto:|ttprint:/i.test(v || '');
  const off = e => {
    const el = e.target.closest && e.target.closest('a,button,[onclick]');
    if (!el || bar.contains(el) || !(el.hasAttribute('data-wa') || out(el.getAttribute('href')) || out(el.getAttribute('onclick')))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    show(true, 'Practice copy: nothing was sent and nobody was called.', false);
    clearTimeout(timer); timer = setTimeout(() => show(false), 4000);
  };
  ['click', 'auxclick'].forEach(t => window.addEventListener(t, off, true));
  const open = window.open; window.open = function (u) { return out(String(u || '')) ? null : open.apply(window, arguments); };
})();
