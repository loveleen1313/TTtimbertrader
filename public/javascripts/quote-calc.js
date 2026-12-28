// Quotation: units, size to sq ft, totals and amounts in words. The form (browser) and the paper (server) use the same file.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.TTQuote = make(); })(this, function () {
  // t: what stands after "per"   q: how the quantity is counted   per: day / month / '' (once)   piece: the unit when the size of one piece is given
  const UNITS = {
    pd: { t: 'piece per day', q: 'Nos.', per: 'day' }, sd: { t: 'set per day', q: 'Sets', per: 'day' }, fd: { t: 'sq ft per day', q: 'sq ft', per: 'day', piece: 'pd' }, dd: { t: 'day', q: 'Nos.', per: 'day' },
    pm: { t: 'piece per month', q: 'Nos.', per: 'month' }, sm: { t: 'set per month', q: 'Sets', per: 'month' }, fm: { t: 'sq ft per month', q: 'sq ft', per: 'month', piece: 'pm' }, mm: { t: 'month', q: 'Nos.', per: 'month' },
    p: { t: 'piece', q: 'Nos.', per: '' }, s: { t: 'set', q: 'Sets', per: '' }, f: { t: 'sq ft', q: 'sq ft', per: '', piece: 'p' }, r: { t: 'running ft', q: 'ft', per: '' }, kg: { t: 'kg', q: 'kg', per: '' },
    trip: { t: 'trip', q: 'Trips', per: '' }, job: { t: 'job (lump sum)', q: 'Job', per: '' }
  };
  const GROUPS = [['Rent by day', ['pd', 'sd', 'fd', 'dd']], ['Rent by month', ['pm', 'sm', 'fm', 'mm']], ['One time', ['p', 's', 'f', 'r', 'kg', 'trip', 'job']]];
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const plain = n => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 3 });
  const inr = (n, two) => '₹ ' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: two || n % 1 ? 2 : 0, maximumFractionDigits: 2 });

  // One line as it is printed
  function line(it) {
    const u = UNITS[it.unit] || UNITS.pd, qty = Number(it.qty) || 0, rate = Number(it.rate) || 0, a = Number(it.a) || 0, b = Number(it.b) || 0;
    const out = { name: it.name, detail: it.detail || '', note: '', qty, unit: u, rate, amount: r2(qty * rate) };
    if (u.piece && a > 0 && b > 0) {
      const sq = Math.round(a * (it.inch ? b / 12 : b) * 1000) / 1000;
      out.detail = [out.detail, plain(a) + ' ft × ' + plain(b) + (it.inch ? ' inch' : ' ft')].filter(Boolean).join(', ');
      out.note = plain(sq) + ' sq ft @ ₹' + plain(rate) + ' per sq ft';
      out.unit = UNITS[u.piece]; out.rate = r2(sq * rate); out.amount = r2(qty * out.rate);
    }
    return out;
  }
  const count = l => (l.qty === 1 ? l.unit.q.replace(/^(Set|Trip)s$/, '$1') : l.unit.q);   // 1 Set, 2 Sets
  // Rent of a day and of a month and one-time work are never added together
  function totals(lines) {
    const out = [];
    [['day', 'Total per day'], ['month', 'Total per month'], ['', 'Total']].forEach(([per, label]) => {
      const mine = lines.filter(l => l.unit.per === per && l.amount > 0); if (!mine.length) return;
      const sum = r2(mine.reduce((n, l) => n + l.amount, 0)), gst = r2(sum * 0.18);
      out.push({ per, label, sum, gst, all: r2(sum + gst) });
    });
    if (out.length > 1) out.forEach(t => { if (!t.per) t.label = 'Total, one time'; });
    return out;
  }
  const ONE = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TEN = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  function words(n) {
    n = Math.floor(Number(n) || 0);
    const two = x => (x < 20 ? ONE[x] : TEN[Math.floor(x / 10)] + (x % 10 ? ' ' + ONE[x % 10] : ''));
    const say = x => [[1e7, 'Crore'], [1e5, 'Lakh'], [1e3, 'Thousand'], [100, 'Hundred']].reduce((s, [v, w]) => { const k = Math.floor(x / v); x -= k * v; return k ? s + (k > 99 ? say(k) : two(k)) + ' ' + w + ' ' : s; }, '') + two(x);
    return n ? say(n).trim() : 'Zero';
  }
  return { UNITS, GROUPS, line, count, totals, words, inr, plain, r2 };
});
