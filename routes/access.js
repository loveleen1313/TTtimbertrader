// Who may see the private parts of the software. Login names (username), any letter case.
// Everyone else gets the normal "Not Found" page, as if the page did not exist,
// and the menu links are hidden from them.
const LISTS = {
  moneyChart: ['Loveleen1313', 'narinderbanga', 'gurpreet']   // /totalmoneychart (Cash flow)
};

function can(req, what) {
  const u = req && req.user && typeof req.isAuthenticated === 'function' && req.isAuthenticated()
    ? String(req.user.username || '').toLowerCase() : '';
  return !!u && (LISTS[what] || []).some(n => n.toLowerCase() === u);
}

// Route guard: logged out -> login page; logged in but not on the list -> Not Found.
function only(what) {
  return (req, res, next) => {
    if (!(req.isAuthenticated && req.isAuthenticated())) return res.redirect('/login');
    return can(req, what) ? next() : next('route');
  };
}

// Puts canMoneyChart on every page, for the menu.
function locals(req, res, next) {
  res.locals.canMoneyChart = can(req, 'moneyChart');
  next();
}

module.exports = { can, only, locals };
