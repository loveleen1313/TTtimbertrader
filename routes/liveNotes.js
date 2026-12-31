// "Tamanna · New cash sale …" in the bottom right corner of everybody else's screen.
// Every daybook entry comes here (routes/daybook.js); only the main things in SHOW are sent on, never to the person
// who did it. The page (public/javascripts/live-notes.js) also asks for what came while it was opening.
// Work done on a phone makes every computer beep, also the computer of the same person.
const mongoose = require('mongoose');
const { isPhone } = require('./currentUser');

// start of the daybook text, title on the screen, colour
const SHOW = [
  [/^New Receipt /, 'New receipt', 'good'],
  [/^Sale bill created/, 'New sale', 'good'],
  [/^(Items|Scaffolding|Farma) added to receipt/, '$1 added', 'good'],
  [/^(Items|Farma|Scaffolding)( pieces)? returned/, '$1 returned', 'info'],
  [/^New Cash credited /, 'Money on receipt', 'money'],
  [/^Money entry added \(dashboard\)/, 'Money entry', 'money'],
  [/^Pending money received/, 'Pending money received', 'money'],
  [/^Receipt cleared \(account closed\)/, 'Receipt closed', 'good'],
  [/^Joint bill closed \(all its receipts\)/, 'Joint bill closed', 'good'],
  [/^Receipt clear undone \(reopened\)/, 'Receipt opened again', 'warn'],
  [/^Receipt flag changed/, 'Flag', 'warn'],
  [/^Transport status changed/, 'Transport', 'info'],
  [/^Quotation made/, 'New quotation', 'good'],
  [/^GST bill finalised & saved/, 'GST bill saved', 'good'],
  [/^Purchase saved/, 'New purchase', 'money'],
  [/^Purchase payment added/, 'Purchase payment', 'money'],
  [/^Missed enquiry noted/, 'Missed enquiry', 'info'],
  [/^Receipt deleted/, 'Receipt deleted', 'bad'],
  [/^Sale bill deleted/, 'Sale deleted', 'bad'],
  [/^Purchase deleted/, 'Purchase deleted', 'bad'],
  [/^Money entry deleted( from receipt)?/, 'Money entry deleted', 'bad']
];

function read(text) {
  for (const [start, title, kind] of SHOW) {
    const m = String(text || '').match(start);
    if (!m) continue;
    const rest = String(text).slice(m[0].length).replace(/^[\s:·]+/, '').replace(/ for Amount of Rs /, ' · ₹').replace(/\(\s*(.*?)\s*\)\s*$/, '($1)').replace(/\s+/g, ' ').trim();
    return { title: title.replace('$1', m[1]), kind, text: rest.length > 170 ? rest.slice(0, 168).trimEnd() + '…' : rest };
  }
  return null;
}

let io = null;
const names = new Map();                 // username -> { name, at }
async function nameOf(username) {
  const known = names.get(username);
  if (known && Date.now() - known.at < 6e5) return known.name;
  const u = await mongoose.model('User').findOne({ username }).select('fullname').lean().catch(() => null);
  const name = (u && String(u.fullname || '').trim()) || username;
  names.set(username, { name, at: Date.now() });
  return name;
}
async function note(d) {
  const n = read(d.daybookinandout);
  return n && { id: String(d._id), who: await nameOf(String(d.maker || '')), at: d._id.getTimestamp().getTime(), phone: !!d.phone, ...n };
}

async function tell(d) {
  if (!io) return;
  const n = await note(d);
  if (n) io.except((d.phone ? 'phone:' : 'user:') + d.maker).emit('note', n);
}

function start(server) {
  io = server;
  io.on('connection', socket => {
    const user = String(socket.request.session.passport.user);
    const phone = isPhone(socket.request.headers);
    socket.join(phone ? ['user:' + user, 'phone:' + user] : 'user:' + user);
    // What came since this browser last looked, at most 10 minutes back
    socket.on('notes since', async (last, answer) => {
      if (typeof answer !== 'function') return;
      try {
        const Daybook = mongoose.model('Daybook'), OID = mongoose.Types.ObjectId;
        const early = OID.createFromTime(Math.floor(Date.now() / 1000) - 600), known = /^[0-9a-f]{24}$/.test(String(last));
        const from = known && String(last) > String(early) ? new OID(String(last)) : early;
        const rows = await Daybook.find({ _id: { $gt: from } }).sort({ _id: 1 }).limit(200).lean();
        const mine = known ? rows.filter(d => (d.maker !== user || (d.phone && !phone)) && read(d.daybookinandout)).slice(-4) : [];   // first visit: nothing old
        answer({ last: rows.length ? String(rows[rows.length - 1]._id) : String(from), notes: await Promise.all(mine.map(note)) });
      } catch (e) { console.error('Live notes:', e.message); answer({ last: '', notes: [] }); }
    });
  });
}

module.exports = { start, tell, read };
