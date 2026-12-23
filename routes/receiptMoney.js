// Money on a receipt: what we really hold, and what the customer has only promised ("pending").
// Pending money is shown as pending and is not counted as received, on slips, bills and when closing.
// Old pending entries (before 23 Dec 2026) are on receipts that were closed counting them, so they stay counted.
const SINCE = new Date('2026-12-23T00:00:00Z');
const num = v => Number(v) || 0;
const isPending = m => !!m && /^\s*pending\s*$/i.test(String(m.modeofpayment || '')) && !(m.Dateandtimeinandout && new Date(m.Dateandtimeinandout) < SINCE);
const net = list => list.reduce((s, m) => s + (m.inandout === 1 ? num(m.amount) : m.inandout === 0 ? -num(m.amount) : 0), 0);

const held = list => net((list || []).filter(m => m && !isPending(m)));                    // received minus given back
const waiting = list => (list || []).filter(m => isPending(m) && m.inandout === 1 && num(m.amount) > 0);
// Still to come on this receipt. Nothing is waiting once it is closed.
const pending = r => (!r || Number(r.final) === 1 ? 0 : net(waiting(r.moneyreceipt)));

module.exports = { isPending, held, waiting, pending };
