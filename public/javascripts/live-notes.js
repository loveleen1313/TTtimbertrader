// What others just did, in the bottom right corner (routes/liveNotes.js). Loaded by the top bar.
// Work done on a phone also makes a computer beep: once, however many pages of the software are open.
(function () {
  if (window.ttLiveNotes || !window.io) return;
  window.ttLiveNotes = true;
  var STAY = 10000, MOST = window.innerWidth <= 768 ? 2 : 4, seen = {}, box;
  var COMPUTER = !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent), LONG = 30000;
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

  // ---- the beep (computers only) ----
  var audio = null, allowed = false, me = String(Math.random());
  function beepOn() { return get('localStorage', 'ttBeepOff') !== '1'; }
  function popup() { return 'Notification' in window ? Notification.permission : 'denied'; }
  function rest() { allowed = true; [].forEach.call(document.querySelectorAll('.ln-hint'), function (h) { h.remove(); }); return audio.suspend(); }
  function wake() { if (audio && !allowed) audio.resume().then(function () { if (!allowed && audio.state === 'running') rest(); }).catch(function () {}); }
  if (COMPUTER && window.AudioContext) {          // a browser gives sound only after the first click or key on the software
    audio = new AudioContext();
    if (audio.state === 'running') rest(); else audio.addEventListener('statechange', function () { if (audio.state === 'running' && !allowed) rest(); });
    ['pointerdown', 'keydown'].forEach(function (k) { document.addEventListener(k, wake, true); });
    // which page is in front: then no Windows message is needed
    var front = function () { put('localStorage', 'ttFront', me); }, back = function () { if (get('localStorage', 'ttFront') === me) put('localStorage', 'ttFront', ''); };
    addEventListener('focus', front); addEventListener('blur', back); addEventListener('pagehide', back); if (document.hasFocus()) front();
  }
  function sound() {
    if (!allowed) return;
    window.ttBeeps = (window.ttBeeps || 0) + 1;
    audio.resume().then(function () {
      var t = audio.currentTime + 0.03, last;
      [[880, 0], [1175, 0.17], [880, 0.5], [1175, 0.67]].forEach(function (p) {
        var o = audio.createOscillator(), v = audio.createGain(); o.frequency.value = p[0]; o.connect(v); v.connect(audio.destination);
        v.gain.setValueAtTime(0, t + p[1]); v.gain.linearRampToValueAtTime(0.4, t + p[1] + 0.01); v.gain.exponentialRampToValueAtTime(0.001, t + p[1] + 0.16);
        o.start(t + p[1]); o.stop(t + p[1] + 0.17); last = o;
      });
      last.onended = function () { audio.suspend(); };
    }).catch(function () {});
  }
  // The first page that takes the note beeps for all
  function first(id, then) {
    var take = function () { var had = get('localStorage', 'ttBeeped').split(' '); if (had.indexOf(id) >= 0) return; put('localStorage', 'ttBeeped', had.concat(id).slice(-40).join(' ')); then(); };
    if (!navigator.locks) return take();
    // the lock is kept a while: what one page writes in localStorage reaches the others a moment later
    navigator.locks.request('ttBeep ' + id, { ifAvailable: true }, function (mine) {
      if (!mine) return;
      take(); return new Promise(function (done) { setTimeout(done, 5000); });
    });
  }
  function alarm(n, e) {
    if (!beepOn()) return;
    var can = popup() === 'granted';
    if (allowed || can) return first(n.id, function () {
      sound();
      if (!can || get('localStorage', 'ttFront')) return;          // the software is not in front: a Windows message too
      try { var w = new Notification(n.title + ' · ' + n.who, { body: n.text, tag: n.id, icon: '/images/tt-favicon.png', silent: allowed }); w.onclick = function () { window.focus(); w.close(); }; } catch (x) { /* not possible here */ }
    });
    make('p', 'ln-hint', 'Click anywhere on this page once to turn on the beep.', e);
  }
  function buttons(e) {
    var row = make('p', 'ln-b', '', e), b = make('button', '', '', row); b.type = 'button';
    var name = function () { b.textContent = beepOn() ? 'Turn beep off' : 'Turn beep on'; }; name();
    b.onclick = function () { put('localStorage', 'ttBeepOff', beepOn() ? '1' : ''); name(); if (beepOn()) sound(); };
    if (popup() !== 'default') return;
    var w = make('button', '', 'Show over other programs too', row); w.type = 'button';
    w.onclick = function () { Notification.requestPermission().then(function (p) { if (p !== 'default') w.remove(); }); };
  }

  function show(n, until) {
    if (!n || !n.id || seen[n.id]) return;
    seen[n.id] = true; upTo(n.id);
    if (!box) { box = make('div', 'ln-box', '', document.body); box.setAttribute('role', 'log'); box.setAttribute('aria-label', 'What others just did'); }
    var e = make('div', 'ln ln-' + n.kind, '', box);
    e.note = n; e.until = until || Date.now() + (COMPUTER && n.phone ? LONG : STAY);
    var head = make('p', 'ln-h', '', e);
    make('b', '', n.title, head); make('span', '', n.who + (n.phone ? ' on phone, ' : ', ') + new Date(n.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }), head);
    if (n.text) make('p', 'ln-t', n.text, e);
    if (COMPUTER && n.phone) { if (!until) alarm(n, e); buttons(e); }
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
