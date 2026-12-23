// Every page needs a login, except the login page itself and the printable bills
// (their links are sometimes shared with customers; nobody can guess them).
const OPEN = [
  /^\/$/, /^\/login\/?$/, /^\/logout\/?$/, /^\/hardware\/login\/?$/,
  /^\/(print|print2|print3|printgst|gstprint|gstprint2|printsale|printgstsale)\/[0-9a-f]{24}\/?$/i,
];

module.exports = function loginGate(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) return next();
  if (req.method === 'GET' && OPEN.some(p => p.test(req.path))) return next();
  if (req.path === '/login' || req.path === '/hardware/login') return next();
  // TT Print on the shop computer has no login but its own key, which shopPrintRoutes checks
  if (req.method === 'POST' && /^\/shopprint\/(next|done)$/.test(req.path) && /^[0-9a-f]{64}$/.test(req.get('X-TT-Print') || '')) return next();
  const door = /^\/hardware(\/|$)/.test(req.path) ? '/hardware/login' : '/login';   // the hardware shop has its own sign-in page
  // Asked by a script on an open page, not by someone opening a page
  const byScript = req.get('sec-fetch-dest') === 'empty' || req.xhr || /json/.test(req.get('content-type') || '');
  if (byScript) return res.status(401).json({ error: 'Please log in again.', login: door });
  if (req.method === 'GET' || req.method === 'HEAD') return res.redirect(door);
  // A form was being saved: do not throw away what was typed
  res.status(401).send('<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Please log in again</title></head>' +
    '<body style="margin:0;font-family:Arial,sans-serif;background:#eef0f4;color:#111"><main style="max-width:460px;margin:12vh auto;padding:28px;background:#fff;border-radius:14px">' +
    '<h1 style="font-size:22px;margin:0 0 10px">You were logged out. This was not saved.</h1>' +
    '<ol style="line-height:1.7;padding-left:20px"><li><a href="' + door + '" target="_blank" rel="noopener" style="color:#1f6f3f;font-weight:bold">Log in here</a> (opens a new tab)</li>' +
    '<li>Come back to this tab and refresh it. Choose Resend or Continue, and it will be saved.</li></ol></main></body></html>');
};
