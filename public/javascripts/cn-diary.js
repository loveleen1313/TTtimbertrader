// Site diary: saves the text, then the photos one by one (made small first, so they open fast and take little room)
(function () {
  const site = document.currentScript.dataset.site, f = document.getElementById('dyForm'), pics = document.getElementById('dyPics'), say = document.getElementById('dySay');
  const small = file => new Promise((ok, no) => {
    const im = new Image(), u = URL.createObjectURL(file); im.onerror = () => { URL.revokeObjectURL(u); no(new Error('This photo cannot be opened: ' + file.name)); };
    im.onload = () => { const k = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      const make = q => c.toBlob(b => (!b ? no(new Error('This photo cannot be opened.')) : b.size > 2.2e5 && q > 0.45 ? make(q - 0.1) : ok(b)), 'image/jpeg', q); make(0.78); };
    im.src = u;
  });
  const post = async (url, body, type) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': type, 'x-json': '1' }, body }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'It was not saved. Please try again.'); return j; };
  let id = null, sent = 0;                                       // after a mistake only what is missing is sent again
  f.addEventListener('submit', async e => {
    e.preventDefault(); const b = f.querySelector('button:not([type=button])'), files = [...pics.files].slice(0, 10), d = Object.fromEntries(new FormData(f)); b.disabled = true; say.className = 'hint';
    try {
      say.textContent = 'Saving…'; if (files.length) d.photos = '1';
      if (!id) id = (await post('/construction/site/' + site + '/diary', JSON.stringify(d), 'application/json')).to;
      for (; sent < files.length; sent++) { say.textContent = 'Photo ' + (sent + 1) + ' of ' + files.length + '…'; await post('/construction/diary/' + id + '/photo', await small(files[sent]), 'image/jpeg'); }
      location.href = '/construction/site/' + site + '?tab=diary&ok=' + encodeURIComponent('Saved.');
    } catch (x) { say.textContent = x.message; say.className = 'neg'; b.disabled = false; }
  });
  document.addEventListener('change', async e => {
    const i = e.target; if (!i.dataset || !i.dataset.web) return; i.disabled = true;
    try { await post('/construction/photo/' + i.dataset.web + '/web', JSON.stringify({ web: i.checked ? '1' : '' }), 'application/json'); } catch (x) { i.checked = !i.checked; alert(x.message); } i.disabled = false;
  });
})();
