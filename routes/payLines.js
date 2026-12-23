// Closing a receipt with several payments: each line is money out (we give) or in (we get), in cash or by Paytm.
// Bill of 1,450 to give back: 1,500 out in cash and 50 in by Paytm. The page sends payWay, payAmount and payMode, one of each per line (pay-lines.js).
const list = v => (v === undefined ? [] : [].concat(v)), p2 = n => Math.round(n * 100) / 100;
const inr = n => '₹' + p2(n).toLocaleString('en-IN');

// null: sent by an older page without lines. { bad }: something is not right. Otherwise { lines, net }, net > 0 = the customer paid us
function read(body) {
  if (!body || body.payAmount === undefined) return null;
  const way = list(body.payWay), mode = list(body.payMode), lines = [];
  for (const [i, v] of list(body.payAmount).entries()) {
    const t = String(v).replace(/[,₹\s]/g, ''); if (!t) continue;
    const amount = p2(Number(t));
    if (!/^\d+(\.\d+)?$/.test(t) || amount > 1e7 || !/^[01]$/.test(way[i]) || !/^(cash|paytm)$/.test(mode[i])) return { bad: true };
    lines.push({ in: way[i] === '1', amount, mode: mode[i] });
  }
  if (!lines.length || lines.length > 20) return { bad: true };
  const some = lines.filter(x => x.amount > 0), use = some.length ? some : [lines[0]];   // nothing to pay: one entry of 0, as always
  return { lines: use, net: p2(use.reduce((s, x) => s + (x.in ? x.amount : -x.amount), 0)) };
}

// For the daybook: "gave ₹1,500 cash, got ₹50 Paytm"
const words = l => l.map(x => (x.in ? 'got ' : 'gave ') + inr(x.amount) + (x.mode === 'cash' ? ' cash' : ' Paytm')).join(', ');

// Joint bill: shares is what each receipt gets of the net (> 0 = customer pays). Gives the entries of each receipt, so that
// every receipt comes to its share and every line comes to what was typed.
function perReceipt(lines, shares) {
  const c = n => Math.round(n * 100), left = shares.map(c), out = shares.map(() => []);
  const signed = lines.map(x => ({ v: c(x.in ? x.amount : -x.amount), mode: x.mode }));
  const main = signed.reduce((m, x) => (Math.abs(x.v) > Math.abs(m.v) ? x : m), signed[0]), big = shares.reduce((m, v, i) => (Math.abs(v) > Math.abs(shares[m]) ? i : m), 0);
  const put = (i, v, mode) => { if (!v) return; const same = out[i].find(e => e.mode === mode && e.v > 0 === v > 0); same ? (same.v += v) : out[i].push({ v, mode }); left[i] -= v; };
  for (const x of signed) {
    if (x === main) continue;
    let v = x.v;
    // the same direction: fill receipts one after the other; change going the other way stays with the biggest one
    if (v > 0 === main.v > 0) for (let i = 0; i < left.length && v; i++) if (left[i] && left[i] > 0 === v > 0) { const t = Math.sign(v) * Math.min(Math.abs(v), Math.abs(left[i])); put(i, t, x.mode); v -= t; }
    put(big, v, x.mode);
  }
  left.slice().forEach((v, i) => put(i, v, main.mode));
  return out.map((l, i) => (l.length ? l : [{ v: 0, mode: main.mode }]).map(e => ({ in: e.v > 0, amount: Math.abs(e.v) / 100, mode: e.mode })));
}

module.exports = { read, words, perReceipt };
