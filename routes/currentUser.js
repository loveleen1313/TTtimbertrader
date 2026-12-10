// Remembers who is logged in for the length of one request, so models can stamp
// "who did this" on new records without every route having to pass the user along.
// Mounted in routes/index.js (passport has already set req.user by then).
const { AsyncLocalStorage } = require('async_hooks');

const store = new AsyncLocalStorage();

function middleware(req, res, next) {
  store.run({ req }, next);
}

function userId() {
  const s = store.getStore();
  return s && s.req && s.req.user ? s.req.user._id : undefined;
}

module.exports = { middleware, userId };
