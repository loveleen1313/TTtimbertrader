// Keeps logins in the database, so a restart of the server does not log anyone out.
// Only a scrambled form of the login ticket is stored: nobody can log in with what is written here.
const crypto = require('crypto');
const mongoose = require('mongoose');
const { Store } = require('express-session');

const DAY = 864e5, IDLE = 14 * DAY;          // a login not used for 14 days ends
const CACHE = 5 * 60 * 1000, HOUR = 36e5;    // read again from the database after 5 minutes; note "still in use" once an hour

const Session = mongoose.model('LoginSession', new mongoose.Schema({
  _id: String,
  data: String,
  expires: { type: Date, index: { expireAfterSeconds: 0 } }   // the database removes ended logins by itself
}, { versionKey: false }), 'loginsessions');

const keyOf = sid => crypto.createHash('sha256').update(String(sid)).digest('hex');
const endOf = s => { const e = s && s.cookie && s.cookie.expires && new Date(s.cookie.expires); return e && !isNaN(e) ? e : new Date(Date.now() + IDLE); };

module.exports = class SessionStore extends Store {
  constructor() {
    super();
    this.near = new Map();    // key -> { data, expires, read, wrote }
    setInterval(() => { const old = Date.now() - CACHE; this.near.forEach((v, k) => { if (v.read < old && v.wrote < Date.now() - HOUR) this.near.delete(k); }); }, CACHE).unref();
  }
  get(sid, cb) {
    const k = keyOf(sid), n = this.near.get(k);
    if (n && Date.now() - n.read < CACHE) return n.expires > new Date() ? cb(null, JSON.parse(n.data)) : this.destroy(sid, () => cb(null, null));
    Session.findById(k).lean().then(d => {
      if (!d || d.expires <= new Date()) { this.near.delete(k); return null; }
      this.near.set(k, { data: d.data, expires: d.expires, read: Date.now(), wrote: +d.expires - IDLE });
      return JSON.parse(d.data);
    }).then(s => cb(null, s), cb);
  }
  set(sid, session, cb) {
    const k = keyOf(sid), data = JSON.stringify(session), expires = endOf(session);
    Session.updateOne({ _id: k }, { $set: { data, expires } }, { upsert: true }).then(() => {
      this.near.set(k, { data, expires, read: Date.now(), wrote: Date.now() });
    }).then(() => cb && cb(null), e => cb && cb(e));
  }
  // The person is still working: move the end forward, but do not write to the database on every click
  touch(sid, session, cb) {
    const k = keyOf(sid), n = this.near.get(k);
    if (n && Date.now() - n.wrote < HOUR) return cb && cb(null);
    const expires = endOf(session);
    if (n) { n.wrote = Date.now(); n.expires = expires; }
    Session.updateOne({ _id: k }, { $set: { expires } }).then(() => cb && cb(null), e => cb && cb(e));
  }
  destroy(sid, cb) {
    const k = keyOf(sid);
    this.near.delete(k);
    Session.deleteOne({ _id: k }).then(() => cb && cb(null), e => cb && cb(e));
  }
};
