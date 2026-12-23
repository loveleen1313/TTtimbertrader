// "Came before 10 am, no rent today (MT)": ticks itself when the return time is before 10 am.
// Once someone has pressed it, it stays as they left it.
//   box   the tick, time   the date and time field, changed   called when the tick changes
window.ttMt = function (box, time, changed) {
  if (!box || !time) return;
  const [day0, clock0] = time.value.split('T');
  let own = box.dataset.own === '1';
  const auto = () => {
    if (own) return;
    const [day, clock] = time.value.split('T');
    // An older date with the time left as it was: the real time is not known, so do not guess
    const on = !!clock && clock !== '00:00' && clock < '10:00' && (day === day0 || clock !== clock0);
    if (on === box.checked) return;
    box.checked = on;
    if (changed) changed();
  };
  box.addEventListener('change', () => { own = true; if (changed) changed(); });
  time.addEventListener('input', auto);
  time.addEventListener('change', auto);
  auto();
};
