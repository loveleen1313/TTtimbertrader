// Call today: the ready WhatsApp message, and noting what the customer said
(function () {
  const $ = id => document.getElementById(id), { today, rows } = JSON.parse($('clData').textContent);
  const rs = n => '₹' + Math.abs(n).toLocaleString('en-IN');
  const plus = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
  const day = (d, lang) => new Date(d).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

  function message(r, lang) {
    const has = k => r.why.find(w => w.kind === k), end = has('ending'), nos = r.nos.join(', '), out = [];
    if (lang === 'hi') {
      out.push('नमस्ते ' + (r.name ? r.name + ' जी' : '') + ',', 'टी.टी. टिम्बर ट्रेडर की ओर से।', 'रसीद ' + nos + ': आज तक का किराया ' + rs(r.due) + ', एडवांस ' + rs(r.advance) + '।');
      if (r.take > 0) out.push('बाकी ' + rs(r.take) + ' है। कृपया भुगतान कर दें।');
      else if (has('close')) out.push(r.take < 0 ? 'सामान वापस आ गया है। आपके ' + rs(r.take) + ' वापस करने हैं, कृपया ऑफिस आकर हिसाब पूरा कर लें।' : 'सामान वापस आ गया है। कृपया हिसाब पूरा कर लें।');
      else if (end) out.push('आपका एडवांस ' + day(end.day, 'hi') + ' तक चलेगा। सामान आगे रखना हो तो कृपया और एडवांस जमा कर दें।');
      else out.push('सामान कब तक चाहिए, कृपया बता दें।');
      out.push('फोन: 9971238816');
    } else {
      out.push('Hello ' + (r.name || '') + ',', 'This is T.T. Timber Trader.', 'Receipt ' + nos + ': rent till today ' + rs(r.due) + ', advance ' + rs(r.advance) + '.');
      if (r.take > 0) out.push('Balance to pay is ' + rs(r.take) + '. Please pay.');
      else if (has('close')) out.push(r.take < 0 ? 'The material is back. We have to return ' + rs(r.take) + ' to you. Please come to the office to close the account.' : 'The material is back. Please come to close the account.');
      else if (end) out.push('Your advance lasts till ' + day(end.day) + '. To keep the material longer, please pay more advance.');
      else out.push('Please tell us how long you need the material.');
      out.push('Phone: 9971238816');
    }
    return out.join('\n');
  }

  const lang = $('clLang'), KEY = 'ttCallLang', all = [...document.querySelectorAll('.cl-row')];
  try { lang.value = localStorage.getItem(KEY) === 'en' ? 'en' : 'hi'; } catch (e) { /* storage blocked */ }
  const texts = () => all.forEach(a => { const r = rows[a.dataset.i], w = a.querySelector('.cl-wa'); if (w) w.href = 'https://wa.me/91' + r.phone + '?text=' + encodeURIComponent(message(r, lang.value)); });
  lang.addEventListener('change', () => { try { localStorage.setItem(KEY, lang.value); } catch (e) { /* only now */ } texts(); });
  texts();

  const count = d => { $('clCount').textContent = Number($('clCount').textContent) + d; };
  all.forEach(a => {
    const b = a.querySelector('.cl-note'), r = rows[a.dataset.i];
    b.addEventListener('click', () => {
      const old = a.querySelector('.cl-form');
      if (old) { old.remove(); b.setAttribute('aria-expanded', 'false'); return; }
      const f = $('clForm').content.firstElementChild.cloneNode(true), err = f.querySelector('.form-err');
      f.next.min = plus(1); f.next.value = plus(3);
      f.querySelectorAll('.quick').forEach(q => q.addEventListener('click', () => {
        f.querySelectorAll('.quick').forEach(x => x.classList.toggle('on', x === q));
        f.text.value = q.textContent; f.next.value = plus(Number(q.dataset.days)); f.text.focus();
      }));
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const go = f.querySelector('.btn-primary'); go.disabled = true; err.hidden = true;
        try {
          const q = await fetch('/calls', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ receipt: r.id, text: f.text.value, next: f.next.value }) });
          const d = await q.json(); if (!q.ok) throw new Error(d.error || 'Not saved. Please try again.');
          const done = document.createElement('div'), n = document.createElement('b'), t = document.createElement('span'), undo = document.createElement('button');
          done.className = 'cl-done'; done.setAttribute('role', 'status'); n.textContent = r.name || 'Customer'; t.textContent = '“' + f.text.value.trim() + '” Call again ' + day(f.next.value) + '.';
          undo.type = 'button'; undo.className = 'btn btn-sm'; undo.textContent = 'Undo';
          undo.addEventListener('click', async () => { undo.disabled = true; const u = await fetch('/delete-phone-call/' + d.id, { method: 'DELETE' }).catch(() => null); if (u && u.ok) { done.replaceWith(a); count(1); } else { undo.disabled = false; undo.textContent = 'Undo did not work, try again'; } });
          done.append(n, t, undo); a.replaceWith(done); f.remove(); b.setAttribute('aria-expanded', 'false'); count(-1);
        } catch (x) { err.textContent = x instanceof TypeError ? 'Please check the internet and try again.' : x.message; err.hidden = false; }
        go.disabled = false;
      });
      a.append(f); b.setAttribute('aria-expanded', 'true'); f.text.focus({ preventScroll: true });
    });
  });
})();
