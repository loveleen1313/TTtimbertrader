// Contractors page (both businesses): pick a work, see the best people and their rates, call them.
// Data and saving: routes/contractorRoutes.js.
(function () {
  const root = document.getElementById('ct'); if (!root) return;
  const D = JSON.parse(document.getElementById('ctData').textContent);
  let people = D.people, work = '', sort = 'best', q = '';
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== '' && k !== false)); return e; };
  const btn = (cls, on, ...kids) => { const b = el('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', on); return b; };
  const icon = n => { const i = el('i', n.startsWith('fa-') && !n.includes(' ') ? 'fa-solid ' + n : n); i.setAttribute('aria-hidden', 'true'); return i; };
  const rs = n => '₹' + Number(n).toLocaleString('en-IN');
  const day = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  const nameOf = p => p.name || p.phone || 'No name';
  const MATERIAL = { labour: 'labour only', with: 'with material' };

  // ---- working out ----
  const score = p => (p.reviews.length ? p.reviews.reduce((s, r) => s + r.stars, 0) / p.reviews.length : 0);
  const word = n => D.stars[Math.max(1, Math.min(5, Math.round(n)))];
  const isBest = (p, w) => (w ? p.bestFor.includes(w) : p.bestFor.length > 0);
  // the newest rate of each kind (work + type + unit + labour or with material); p.rates is newest first
  const kindOf = r => [r.work, r.kind.toLowerCase(), r.unit, r.material].join('|');
  const latest = (p, w) => { const seen = new Set(); return p.rates.filter(r => (!w || r.work === w) && !seen.has(kindOf(r)) && seen.add(kindOf(r))); };
  const rateText = r => rs(r.rate) + (r.to ? ' to ' + rs(r.to) : '') + (r.unit === 'full job' ? ' full job' : ' per ' + r.unit);
  function stars(n, big) { const s = el('span', 'ct-stars' + (big ? ' big' : '')); s.setAttribute('aria-hidden', 'true'); for (let i = 1; i <= 5; i++) s.append(el('i', 'fa-star ' + (i <= Math.round(n) ? 'fa-solid' : 'fa-regular'))); return s; }

  function shown() {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = people.filter(p => (!work || p.works.includes(work)) && words.every(w => [p.name, p.phone, p.phone2, p.area, p.note, ...p.works, ...p.rates.map(r => r.kind + ' ' + r.what)].join(' ').toLowerCase().includes(w)));
    const best = (a, b) => isBest(b, work) - isBest(a, work) || score(b) - score(a) || b.reviews.length - a.reviews.length;
    if (sort === 'new') return hit.sort((a, b) => new Date(b.added) - new Date(a.added));
    if (sort === 'low') {   // rates can be compared only in one unit: the unit most people gave comes first
      const count = {}; hit.forEach(p => new Set(latest(p, work).map(r => r.unit)).forEach(u => { count[u] = (count[u] || 0) + 1; }));
      const units = Object.keys(count).sort((a, b) => count[b] - count[a]);
      const key = p => { for (let i = 0; i < units.length; i++) { const m = latest(p, work).filter(r => r.unit === units[i]).map(r => r.rate); if (m.length) return [i, Math.min(...m)]; } return [99, 0]; };
      const K = new Map(hit.map(p => [p, key(p)]));
      return hit.sort((a, b) => K.get(a)[0] - K.get(b)[0] || K.get(a)[1] - K.get(b)[1] || best(a, b));
    }
    return hit.sort(best);
  }

  // ---- page ----
  const say = el('div', 'ct-say'); say.setAttribute('role', 'status');
  const search = el('input', 'field'); search.type = 'search'; search.placeholder = 'Name, phone, area or work'; search.setAttribute('aria-label', 'Search contractors'); search.maxLength = 60;
  search.addEventListener('input', () => { q = search.value.trim(); drawList(); });
  const order = el('select', 'field'); order.setAttribute('aria-label', 'Order');
  [['best', 'Best first'], ['low', 'Lowest rate first'], ['new', 'Newest first']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; order.append(o); });
  order.addEventListener('change', () => { sort = order.value; drawList(); });
  const tools = el('div', 'ct-tools', search, order, btn('btn btn-primary', () => openForm(), icon('fa-plus'), 'Add contractor'));
  const works = el('div', 'ct-works'); works.setAttribute('role', 'group'); works.setAttribute('aria-label', 'Work');
  const list = el('div', 'ct-list');
  root.append(tools, say, works, list);

  let hideSay = null;
  function tell(text, bad, action) { clearTimeout(hideSay); say.className = 'ct-say on' + (bad ? ' bad' : ''); say.replaceChildren(text, ...(action ? [action] : [])); hideSay = setTimeout(() => { say.className = 'ct-say'; say.replaceChildren(); }, action ? 12000 : 6000); }

  function drawWorks() {
    const count = new Map(); people.forEach(p => p.works.forEach(w => count.set(w, (count.get(w) || 0) + 1)));
    if (work && !count.has(work)) work = '';
    const one = (w, text, n) => { const b = btn('ct-work', () => { work = w; drawWorks(); drawList(); }, text, el('span', '', String(n))); b.setAttribute('aria-pressed', String(work === w)); return b; };
    works.replaceChildren(...(people.length ? [one('', 'All', people.length), ...[...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([w, n]) => one(w, w, n))] : []));
  }
  const callUrl = p => 'tel:' + p.phone;
  const waUrl = p => { const d = p.phone; return /^[6-9]\d{9}$/.test(d) ? 'https://wa.me/91' + d : ''; };
  function contact(p) {
    const out = [];
    if (p.phone) { const a = el('a', 'btn', icon('fa-phone'), p.phone); a.href = callUrl(p); out.push(a); }
    if (waUrl(p)) { const a = el('a', 'btn', icon('fa-brands fa-whatsapp')); a.href = waUrl(p); a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('aria-label', 'WhatsApp ' + nameOf(p)); out.push(a); }
    return out;
  }
  function badges(p) { return (work ? p.bestFor.filter(w => w === work) : p.bestFor).map(w => el('span', 'ct-best', icon('fa-trophy'), 'Best for ' + w)); }

  function row(p) {
    const all = latest(p, work), n = p.reviews.length, used = p.reviews.filter(r => r.used).length;
    const open = btn('ct-name', () => openPerson(p.id), nameOf(p));
    const others = p.works.filter(w => w !== work);
    const rates = el('div', 'ct-rates', all.length ? all.slice(0, 3).map(r => el('p', '', el('b', '', rateText(r)), ' ' + [r.kind || (work ? '' : r.work), MATERIAL[r.material], r.what].filter(Boolean).join(', '))) : el('p', 'none', 'No rate noted'), all.length > 3 ? el('p', 'none', '+' + (all.length - 3) + ' more') : '');
    const how = el('div', 'ct-how', n ? [stars(score(p)), el('b', '', word(score(p))), el('small', '', n + (n === 1 ? ' review' : ' reviews') + (used ? ', we used them' : ''))] : el('small', '', 'No review yet'));
    const li = el('article', 'ct-row' + (n && score(p) < 1.5 ? ' avoid' : ''),
      el('div', 'ct-who', open, el('div', 'ct-badges', badges(p)), el('p', '', [work && others.length ? 'Also ' + others.join(', ') : work ? '' : p.works.join(', '), p.area].filter(Boolean).join(' · '))), rates, how, el('div', 'ct-call', contact(p)));
    return li;
  }
  function drawList() {
    const rows = shown();
    root.classList.toggle('ct-new', !people.length);
    if (!people.length) return list.replaceChildren(el('div', 'ct-empty', el('h2', '', 'No contractor saved yet'), el('p', '', 'When a painter, electrician or any other worker leaves a number, save it here with the rate. Later you can pick a work and see who is best.'), btn('btn btn-primary', () => openForm(), icon('fa-plus'), 'Add the first one')));
    list.replaceChildren(...(rows.length ? rows.map(row) : [el('div', 'ct-empty', el('p', '', 'Nobody found' + (q ? ' for “' + q + '”' : '') + (work ? ' in ' + work : '') + '.'), btn('btn', () => { q = search.value = ''; work = ''; drawWorks(); drawList(); }, 'Show all'))]));
  }

  // ---- saving ----
  async function send(path, body) {
    let r, d; const photo = body instanceof Blob;
    try { r = await fetch(D.base + path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': photo ? 'image/jpeg' : 'application/json', Accept: 'application/json' }, body: photo ? body : JSON.stringify(body || {}) }); } catch (e) { throw new Error('No internet. It was not saved.'); }
    d = await r.json().catch(() => null);
    if (r.status === 401) throw new Error('You were logged out. Open the login page in a new tab, log in, then save again.');
    if (!r.ok || !d || !d.person) throw Object.assign(new Error((d && d.error) || 'It was not saved. Please try again.'), { id: d && d.id });
    const i = people.findIndex(p => p.id === d.person.id);
    if (d.gone) { if (i > -1) people.splice(i, 1); } else {
      if (i > -1) people[i] = d.person; else people.unshift(d.person);
      if (d.before) people.forEach(p => { if (p.id !== d.person.id) p.bestFor = p.bestFor.filter(w => !d.person.bestFor.includes(w)); });
    }
    drawWorks(); drawList();
    return d;
  }
  // a photo from the phone is big: made small here, but a rate list must still be readable
  function small(file) {
    return new Promise((ok, bad) => {
      const im = new Image(), u = URL.createObjectURL(file), no = () => bad(new Error('This photo could not be opened. Please choose another one.'));
      im.onerror = no;
      im.onload = () => {
        if (!im.naturalWidth) return no();
        const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'), x = c.getContext('2d');
        c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        const make = q => c.toBlob(b => (!b ? no() : b.size > 8e5 && q > 0.4 ? make(q - 0.15) : ok(b)), 'image/jpeg', q); make(0.8);
      };
      im.src = u;
    });
  }
  // a form that saves once, keeps what was typed when it fails, and says why
  function onSave(form, path, read, done) {
    const err = form.querySelector('.ct-err'), b = form.querySelector('[type=submit]');
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (b.disabled) return; b.disabled = true; err.replaceChildren();
      try { done(await send(path, read())); }
      catch (x) { err.replaceChildren(x.message); if (x.id) err.append(' ', btn('ct-link', () => { dlg.close(); openPerson(x.id); }, 'Open')); }
      b.disabled = false;
    });
  }

  // ---- form pieces ----
  const dlg = el('dialog', 'ct-dlg'); root.append(dlg);
  dlg.addEventListener('click', e => { if (e.target === dlg && !dlg.querySelector('form.wide')) dlg.close(); });   // outside click closes, but never throws away a new entry
  const label = (text, input, cls) => el('label', 'ct-f ' + (cls || ''), el('span', '', text), input);
  const input = (name, value, o = {}) => { const i = el(o.area ? 'textarea' : 'input', 'field'); i.name = name; i.value = value || ''; i.maxLength = o.max || 80; if (o.mode) i.inputMode = o.mode; if (o.ph) i.placeholder = o.ph; i.autocomplete = 'off'; return i; };
  const select = (name, pairs, value) => { const s = el('select', 'field'); s.name = name; pairs.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; s.append(o); }); if (value !== undefined) s.value = value; return s; };
  const choice = (type, name, value, on, ...kids) => { const i = el('input'); i.type = type; i.name = name; i.value = value; i.checked = !!on; return el('label', 'ct-pick', i, el('span', '', ...kids)); };
  const head = (title, ...more) => el('header', 'ct-dh', el('div', '', el('h2', '', title), ...more), (() => { const b = btn('ct-x', () => dlg.close(), icon('fa-xmark')); b.setAttribute('aria-label', 'Close'); return b; })());
  const foot = (text, cancel) => el('div', 'ct-foot', (() => { const e = el('p', 'ct-err'); e.setAttribute('role', 'alert'); return e; })(), cancel || '', (() => { const b = el('button', 'btn btn-primary', text); b.type = 'submit'; return b; })());

  function workPicker(chosen, change) {
    const box = el('div', 'ct-picks'), own = input('', '', { max: 40, ph: 'Other work' }); own.setAttribute('aria-label', 'Other work');
    const known = () => [...new Set([...D.works, ...people.flatMap(p => p.works), ...chosen])];
    const pick = (w, on) => { const l = choice('checkbox', 'work', w, on, w); l.firstChild.addEventListener('change', change); return l; };
    known().forEach(w => box.append(pick(w, chosen.includes(w))));
    const add = () => { const w = own.value.replace(/\s+/g, ' ').trim(); if (!w) return; const old = [...box.querySelectorAll('input[type=checkbox]')].find(i => same(i.value, w)); if (old) old.checked = true; else box.insertBefore(pick(w, true), more); own.value = ''; change(); };
    const more = el('span', 'ct-own', own, btn('btn', add, 'Add'));
    own.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    box.append(more);
    box.read = () => { add(); return [...box.querySelectorAll('input[type=checkbox]:checked')].map(i => i.value); };
    box.chosen = () => [...box.querySelectorAll('input[type=checkbox]:checked')].map(i => i.value);
    return box;
  }
  function rateFields(list, last) {   // last: their newest rate, so only the number has to be typed
    const w = select('rateWork', list.map(x => [x, x]));
    const f = el('div', 'ct-grid', label('Rate (₹)', input('rate', '', { mode: 'decimal', max: 14 })), label('Up to (₹), if any', input('rateTo', '', { mode: 'decimal', max: 14 })), label('For each', select('unit', D.units.map(u => [u, u]))), label('Material', select('material', [['', 'Not said'], ['labour', 'Labour only'], ['with', 'With material']])), label('For work', w), label('Type, if any', input('kind', '', { max: 60, ph: 'Gypsum, PVC, 2 coats' })), label('What is included', input('what', '', { max: 160, ph: '2 coats with putty' }), 'all'));
    f.works = l => { const old = w.value; w.replaceChildren(...l.map(x => { const o = el('option', '', x); o.value = x; return o; })); if (l.includes(old)) w.value = old; w.closest('label').hidden = l.length < 2; };
    f.works(list);
    if (last) (last.kind ? ['unit', 'material'] : ['unit', 'material', 'what']).forEach(k => { f.querySelector('[name=' + k + ']').value = last[k]; });
    if (last && list.includes(last.work)) w.value = last.work;
    return f;
  }
  function manyFields(list, last) {   // a whole rate list: one type on each line
    const lines = input('lines', '', { area: true, max: 4000, ph: 'Gypsum 80-150\nPVC 50-100\nGlass 250' }); lines.rows = 7;
    const w = label('For work', select('rateWork', list.map(x => [x, x]))); w.hidden = list.length < 2;
    const f = el('div', 'ct-grid', label('One type and its rate on each line', lines, 'all'), label('For each', select('unit', D.units.map(u => [u, u]))), label('Material', select('material', [['', 'Not said'], ['labour', 'Labour only'], ['with', 'With material']])), w);
    if (last) ['unit', 'material'].forEach(k => { f.querySelector('[name=' + k + ']').value = last[k]; });
    return f;
  }
  function reviewFields() {
    const from = label('Who told us', input('from', '', { max: 60 }));
    const src = el('div', 'ct-picks', choice('radio', 'used', '0', true, 'Someone told us'), choice('radio', 'used', '1', false, 'We used them'));
    src.addEventListener('change', () => { from.hidden = src.querySelector('input:checked').value === '1'; });
    const lv = el('div', 'ct-levels', [5, 4, 3, 2, 1].map(n => choice('radio', 'stars', n, false, stars(n), D.stars[n])));
    lv.setAttribute('role', 'radiogroup'); lv.setAttribute('aria-label', 'How good are they');
    return el('div', 'ct-rev', lv, src, el('div', 'ct-grid', from, label('What was good or bad', input('review', '', { max: 400 }), 'two')));
  }
  const read = form => Object.fromEntries([...new FormData(form)].filter(([k]) => k && k !== 'work'));
  const show = (...kids) => { dlg.replaceChildren(el('div', 'ct-in', ...kids)); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };

  // ---- add / edit ----
  function openForm(p) {
    const areas = el('datalist'); areas.id = 'ctAreas'; [...new Set(people.map(x => x.area).filter(Boolean))].forEach(a => { const o = el('option'); o.value = a; areas.append(o); });
    const area = input('area', p && p.area); area.setAttribute('list', 'ctAreas');
    const picker = workPicker(p ? p.works : work ? [work] : [], () => { if (rate) { rate.works(picker.chosen()); bestFor(); } });
    const bestFor = () => { bestText.textContent = 'Best person we know for ' + (rate.querySelector('[name=rateWork]').value || 'this work'); };
    const rate = p ? null : rateFields(work ? [work] : []);
    const best = p ? null : choice('checkbox', 'best', '1', false, icon('fa-trophy'), el('b', '', 'Best person we know for ' + (work || 'this work'))), bestText = best && best.querySelector('b');
    if (rate) rate.querySelector('[name=rateWork]').addEventListener('change', bestFor);
    const name = input('name', p && p.name);
    const form = el('form', 'wide', 
      el('div', 'ct-grid', label('Name', name), label('Phone', input('phone', p && p.phone, { mode: 'tel', max: 16 })), label('Second phone', input('phone2', p && p.phone2, { mode: 'tel', max: 16 })), label('Area', area)),
      el('fieldset', '', el('legend', '', 'Work they do'), picker),
      rate && el('fieldset', '', el('legend', '', 'Their rate'), rate),
      rate && el('fieldset', '', el('legend', '', 'How good are they'), reviewFields(), el('div', 'ct-picks', best)),
      label('Anything to remember', input('note', p && p.note, { area: true, max: 600, ph: 'Team of 8, free after Diwali' })), areas,
      foot(p ? 'Save changes' : 'Save contractor', btn('btn', () => (p ? openPerson(p.id) : dlg.close()), 'Cancel')));
    form.noValidate = true;
    onSave(form, p ? '/' + p.id : '', () => Object.assign(read(form), { works: picker.read() }), d => { dlg.close(); if (p) openPerson(p.id); tell(nameOf(d.person) + ' is saved.' + (d.before ? ' ' + d.before + ' was the best for this work before.' : '')); });
    show(head(p ? 'Edit ' + nameOf(p) : 'Add contractor'), form);
    if (!p && matchMedia('(min-width: 769px)').matches) name.focus();
  }

  // ---- one person ----
  function openPerson(id) {
    const p = people.find(x => x.id === id); if (!p) return tell('This person is not in the list any more.', true);
    const act = (path, body, after) => async e => { const b = e.currentTarget; b.disabled = true; try { after(await send('/' + id + path, body)); } catch (x) { b.disabled = false; err.textContent = x.message; } };
    const again = () => openPerson(id), err = el('p', 'ct-err'); err.setAttribute('role', 'alert');
    const cut = (path, what) => { const b = btn('ct-link cut', act(path + '/delete', {}, again), 'Delete'); b.setAttribute('aria-label', 'Delete ' + what); return b; };
    const seen = new Set();
    const rates = p.rates.map(r => { const k = kindOf(r), old = seen.has(k); seen.add(k);
      return el('li', old ? 'old' : '', el('div', '', el('b', '', rateText(r)), el('span', '', [r.kind || r.work, MATERIAL[r.material], r.what].filter(Boolean).join(', ')), el('small', '', (old ? 'Old rate, ' : '') + day(r.at) + (r.by ? ', noted by ' + r.by : ''))), cut('/rate/' + r.id, 'this rate')); });
    const reviews = p.reviews.map(r => el('li', '', el('div', '', el('b', '', stars(r.stars), ' ' + D.stars[r.stars]), r.text ? el('span', '', r.text) : '', el('small', '', (r.used ? 'We used them' : r.from ? r.from + ' told us' : 'Someone told us') + ', ' + day(r.at) + (r.by ? ', noted by ' + r.by : ''))), cut('/review/' + r.id, 'this review')));
    const adder = (text, fields, path) => { const box = el('div'), open = btn('btn', () => { const f = el('form', 'ct-sub', fields(), foot('Save', btn('btn', () => box.replaceChildren(open), 'Cancel'))); f.noValidate = true; onSave(f, '/' + id + path, () => read(f), again); box.replaceChildren(f); const i = f.querySelector('input, textarea'); if (i) i.focus(); }, icon('fa-plus'), text); box.append(open); return box; };
    const best = p.works.map(w => { const on = p.bestFor.includes(w), b = btn('ct-mark' + (on ? ' on' : ''), act('/best', { work: w, on: !on }, d => { again(); if (d.before) dlg.querySelector('.ct-err').textContent = d.before + ' was the best for ' + w + ' before.'; }), icon('fa-trophy'), (on ? 'Best for ' : 'Mark best for ') + w); b.setAttribute('aria-pressed', String(on)); return b; });
    const photos = p.photos.map((x, i) => { const url = D.base + '/' + id + '/photo/' + x, im = el('img'), a = el('a', '', im); im.src = url; im.loading = 'lazy'; im.alt = 'Photo ' + (i + 1) + ' of ' + nameOf(p); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return el('li', '', a, cut('/photo/' + x, 'photo ' + (i + 1))); });
    const file = el('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
    const addPhoto = btn('btn', () => file.click(), icon('fa-camera'), 'Add photo');
    file.addEventListener('change', async () => { if (!file.files[0]) return; addPhoto.disabled = true; err.textContent = ''; try { await send('/' + id + '/photo', await small(file.files[0])); again(); } catch (x) { addPhoto.disabled = false; file.value = ''; err.textContent = x.message; err.scrollIntoView({ block: 'center' }); } });
    const n = p.reviews.length;
    show(head(nameOf(p), el('p', '', [p.works.join(', '), p.area].filter(Boolean).join(' · '))),
      el('div', 'ct-call', contact(p), p.phone2 ? (() => { const a = el('a', 'btn', icon('fa-phone'), p.phone2); a.href = 'tel:' + p.phone2; return a; })() : ''), err,
      p.note ? el('p', 'ct-note', p.note) : '',
      el('div', 'ct-marks', best),
      el('section', '', el('h3', '', 'Rates'), rates.length ? el('ul', 'ct-lines', rates) : '', el('div', 'ct-adds', adder('Add rate', () => rateFields(p.works, p.rates[0]), '/rate'), adder('Add many rates', () => manyFields(p.works, p.rates[0]), '/rates'))),
      el('section', '', el('h3', '', 'Photos'), photos.length ? el('ul', 'ct-photos', photos) : '', file, addPhoto),
      el('section', '', el('h3', '', 'How good', n ? el('span', '', stars(score(p)), ' ' + word(score(p)) + ', ' + n + (n === 1 ? ' review' : ' reviews')) : ''), reviews.length ? el('ul', 'ct-lines', reviews) : '', adder('Add review', reviewFields, '/review')),
      el('div', 'ct-end', el('small', '', 'Saved ' + day(p.added) + (p.by ? ' by ' + p.by : '')), btn('btn', () => openForm(p), icon('fa-pen'), 'Edit'),
        btn('btn btn-bad', act('/delete', {}, () => { dlg.close(); tell(nameOf(p) + ' is deleted.', false, btn('ct-link', async () => { try { await send('/' + id + '/restore'); tell(nameOf(p) + ' is back.'); } catch (x) { tell(x.message, true); } }, 'Bring back')); }), icon('fa-trash-can'), 'Delete')));
  }

  drawWorks(); drawList();
})();
