// Cash in hand in the top bar: your own figure of today; a press shows everyone's (/cash/today.json, routes/cashRoutes.js)
(function () {
  var btn = document.getElementById('ttCashBtn'), panel = document.getElementById('ttCashPanel');
  if (!btn || !panel) return;
  var list = document.getElementById('ttCashList'), sub = document.getElementById('ttCashSub'), figure = btn.querySelector('b');
  var inr = function (n) { return (n < 0 ? '−₹' : '₹') + Math.abs(Math.round(n)).toLocaleString('en-IN'); };
  function make(tag, cls, text, into) { var e = document.createElement(tag); e.className = cls; e.textContent = text; into.appendChild(e); return e; }

  window.ttCash = function () {
    return fetch('/cash/today.json', { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (r) { return r.ok && (r.headers.get('content-type') || '').indexOf('json') >= 0 ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.mine) { btn.hidden = true; return; }              // this login does not handle cash
        btn.hidden = false;
        figure.textContent = inr(d.mine.amount);
        btn.classList.toggle('neg', d.mine.amount < 0);
        btn.title = 'Cash you should have now: ' + inr(d.mine.amount);
        btn.setAttribute('aria-label', btn.title);
        sub.textContent = d.total == null ? 'What each person should have now' : 'All together ' + inr(d.total);
        list.textContent = '';
        d.people.forEach(function (p) {
          var a = make('a', 'tt-cash-row', '', make('li', '', '', list));
          a.href = '/cash/person/' + p.id;
          var who = make('span', '', p.name + (p.me ? ' (you)' : ''), a);
          make('small', '', p.state, who);
          make('b', p.amount < 0 ? 'neg' : '', inr(p.amount), a);
        });
      })
      .catch(function () { /* no internet: the last figure stays */ });
  };
  function open(on) {
    panel.hidden = !on; btn.setAttribute('aria-expanded', String(on));
    if (!on) return;
    var tasks = document.getElementById('ttTasksPanel'), t = document.getElementById('ttTasksBtn');   // one list at a time
    if (tasks && t) { tasks.hidden = true; t.setAttribute('aria-expanded', 'false'); }
    window.ttCash();
  }
  btn.addEventListener('click', function () { open(panel.hidden); });
  document.addEventListener('click', function (e) { if (!btn.contains(e.target) && !panel.contains(e.target)) open(false); }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') open(false); });

  window.ttCash();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) window.ttCash(); });
  setInterval(function () { if (!document.hidden) window.ttCash(); }, 60000);
})();
