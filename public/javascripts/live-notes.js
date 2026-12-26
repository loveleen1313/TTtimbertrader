// What others just did, in the bottom right corner (routes/liveNotes.js). Loaded by the top bar.
(function () {
  if (window.ttLiveNotes || !window.io) return;
  window.ttLiveNotes = true;
  var STAY = 10000, MOST = window.innerWidth <= 768 ? 2 : 4, seen = {}, box;
  function get(store, key) { try { return window[store].getItem(key) || ''; } catch (e) { return ''; } }
  function put(store, key, v) { try { window[store].setItem(key, v); } catch (e) { /* private window */ } }
  function upTo(id) { if (id && id > get('localStorage', 'ttNotesLast')) put('localStorage', 'ttNotesLast', id); }
  function make(tag, cls, text, into) { var e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; into.appendChild(e); return e; }

  // Notes on the screen are kept, so opening another page does not lose them
  function keep() {
    put('sessionStorage', 'ttNotesNow', JSON.stringify([].map.call(box.children, function (e) { return { n: e.note, until: e.until }; })));
  }
  function away(e) { clearTimeout(e.timer); e.remove(); keep(); }
  function wait(e) { clearTimeout(e.timer); e.timer = setTimeout(away, Math.max(500, e.until - Date.now()), e); }

  function show(n, until) {
    if (!n || !n.id || seen[n.id]) return;
    seen[n.id] = true; upTo(n.id);
    if (!box) { box = make('div', 'ln-box', '', document.body); box.setAttribute('role', 'log'); box.setAttribute('aria-label', 'What others just did'); }
    var e = make('div', 'ln ln-' + n.kind, '', box);
    e.note = n; e.until = until || Date.now() + STAY;
    var head = make('p', 'ln-h', '', e);
    make('b', '', n.title, head); make('span', '', n.who + ', ' + new Date(n.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }), head);
    if (n.text) make('p', 'ln-t', n.text, e);
    var x = make('button', 'ln-x', '×', e); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = function () { away(e); };
    e.onmouseenter = function () { clearTimeout(e.timer); };
    e.onmouseleave = function () { e.until = Math.max(e.until, Date.now() + 3000); wait(e); };
    while (box.children.length > MOST) away(box.firstChild);
    wait(e); keep();
  }

  var before = [];
  try { before = JSON.parse(get('sessionStorage', 'ttNotesNow')) || []; } catch (e) { /* nothing kept */ }
  before.forEach(function (k) { if (k && k.until > Date.now() + 500) show(k.n, k.until); });

  var socket = window.io();
  socket.on('note', function (n) { show(n); });
  socket.on('connect', function () {          // also after the phone was asleep or the internet was gone
    socket.emit('notes since', get('localStorage', 'ttNotesLast'), function (a) { (a.notes || []).forEach(function (n) { show(n); }); upTo(a.last); });
  });
})();
