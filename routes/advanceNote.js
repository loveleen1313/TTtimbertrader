// The note on a receipt's advance money entry ends with the receipt's Attach Order No (just the number):
//   "Receipt advance TT/7259 Sachin 4614"
// An entry that was edited keeps its "(E)" at the end: "Receipt advance TT/7259 Sachin 4614 (E)".
const S = v => String(v == null ? '' : v);
const clean = no => S(no).replace(/\s+/g, ' ').trim();

// Replace the old order no at the end of the note (if any) with the new one
function withOrderNo(comment, oldNo, newNo) {
  let c = S(comment).replace(/\s+$/, '');
  const edited = /\s*\(E\)$/.test(c);
  if (edited) c = c.replace(/\s*\(E\)$/, '');
  oldNo = clean(oldNo); newNo = clean(newNo);
  if (oldNo && oldNo !== newNo && c.endsWith(' ' + oldNo)) c = c.slice(0, -(oldNo.length + 1));
  if (newNo && !c.endsWith(' ' + newNo)) c += ' ' + newNo;
  return c + (edited ? ' (E)' : '');
}

// The note for the next payment on a receipt (its customer must be loaded), the same as staff always wrote by copy and paste
function noteFor(receipt) {
  const c = receipt.receiptclientname;
  return withOrderNo(['Receipt advance', clean(receipt.receiptChallannumber), clean(c && c.clientName)].filter(Boolean).join(' '), '', receipt.Attachorderno);
}

const isAdvanceNote = c => /^Receipt advance /i.test(S(c));

// The order no of a receipt changed: change its advance notes too
async function updateAdvanceNotes(receiptId, oldNo, newNo) {
  const moneyinandout = require('./moneyinandout');
  const list = await moneyinandout.find({ receipt: receiptId, comment: /^Receipt advance /i }).select('comment').lean();
  const ops = list.map(m => ({ m, c: withOrderNo(m.comment, oldNo, newNo) })).filter(x => x.c !== x.m.comment)
    .map(x => ({ updateOne: { filter: { _id: x.m._id }, update: { $set: { comment: x.c } } } }));
  if (ops.length) await moneyinandout.bulkWrite(ops);
  return ops.length;
}

module.exports = { withOrderNo, noteFor, isAdvanceNote, updateAdvanceNotes };
