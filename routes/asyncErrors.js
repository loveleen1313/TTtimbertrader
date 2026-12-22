// Express 4 does not catch an error inside an "async" page: one bad page would stop the whole server.
// With this, the error goes to the normal error page and everyone else carries on.
// Loaded first in app.js.
const Layer = require('express/lib/router/layer');

Layer.prototype.handle_request = function (req, res, next) {
  const fn = this.handle;
  if (fn.length > 3) return next();      // an error handler, not a page
  try {
    const p = fn(req, res, next);
    if (p && typeof p.catch === 'function') p.catch(e => next(e || new Error('Unknown error')));
  } catch (e) { next(e); }
};
