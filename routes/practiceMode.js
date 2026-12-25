// Only in the practice copy (scripts/practice.js, TT_PRACTICE=1). On the real site this file is not loaded.
// Its database must be TTpractice, otherwise the software stops at once.
const mongoose = require('mongoose');
const NAME = 'TTpractice', AGAIN = 75;
const stop = () => { console.error('Practice copy: this is not the practice database. Stopped.'); process.exit(1); };

if (!new RegExp('^mongodb[^/]*//[^/]+/' + NAME + '(\\?|$)').test(process.env.MONGO_URI || '')) stop();
mongoose.connection.on('connected', () => { if (mongoose.connection.name !== NAME) stop(); });

const MARK = '<link rel="stylesheet" href="/stylesheets/practice.css"><script src="/javascripts/practice.js"></script>';

module.exports = app => {
  app.use((req, res, next) => {
    const send = res.send;
    res.send = function (body) {
      return send.call(this, typeof body === 'string' && /<html[\s>]/i.test(body) ? body + MARK : body);
    };
    next();
  });
  // Nothing may leave the practice copy: no shop printer, no picture files in the software's folder
  app.use((req, res, next) => (req.method === 'POST' && /^\/(shopprint|upload)(\/|$)/i.test(req.path)
    ? res.status(403).json({ error: 'This is the practice copy. Print at shop is off here.' }) : next()));
  app.post('/practice/fresh', (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ error: 'Please log in.' });
    res.json({ ok: true });
    setTimeout(() => process.exit(AGAIN), 300);
  });
};
