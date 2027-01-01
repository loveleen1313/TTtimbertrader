// Who may see the private parts of the software. Login names (username), any letter case.
// Everyone else gets the normal "Not Found" page, as if the page did not exist,
// and the menu links are hidden from them.
const LISTS = {
  moneyChart: ['Loveleen1313', 'narinderbanga', 'gurpreet'],   // /totalmoneychart (Cash flow)
  itemSummary: ['Loveleen1313', 'narinderbanga', 'gurpreet'],  // /itemsummary (rent earned, to collect)
  hardware: ['Loveleen1313'],                                   // /hardware: TT Hardware, the new shop (only Loveleen until it is final)
  construction: ['Loveleen1313'],                               // /construction: TT Construction, building houses (only Loveleen until it is final; then also 'narinderbanga' and 'gurpreet')
  hardwarePlan: ['Loveleen1313']                                // new hardware work not final yet (/hardware/suggested)
};

function can(req, what) {
  const u = req && req.user && typeof req.isAuthenticated === 'function' && req.isAuthenticated()
    ? String(req.user.username || '').toLowerCase() : '';
  return !!u && (LISTS[what] || []).some(n => n.toLowerCase() === u);
}

// Route guard: logged out -> login page; logged in but not on the list -> Not Found.
function only(what) {
  return (req, res, next) => {
    if (!(req.isAuthenticated && req.isAuthenticated())) return res.redirect(what.startsWith('hardware') ? '/hardware/login' : '/login');
    return can(req, what) ? next() : next('route');
  };
}

// Puts canMoneyChart / canItemSummary / canHardware on every page, for the menu.
function locals(req, res, next) {
  res.locals.canMoneyChart = can(req, 'moneyChart');
  res.locals.canItemSummary = can(req, 'itemSummary');
  res.locals.canHardware = can(req, 'hardware');
  res.locals.canConstruction = can(req, 'construction');
  res.locals.canHardwarePlan = can(req, 'hardwarePlan');
  next();
}

module.exports = { can, only, locals };
