// Choose a transport by kind: Self | Rickshaw | Auto | Tractor … and then the person.
// Works on a normal <select> whose options have data-kind. The select stays in the page (hidden) and
// keeps the value, so forms are saved exactly as before; without this script the select is used.
//   ttTransportPick(select, kinds)   kinds: [{ key, label, icon }]
(function () {
  const css = `
  .ttp { text-align: left; font-family: inherit; }
  .ttp-kinds { display: flex; flex-wrap: wrap; gap: 6px; }
  .ttp button { font: inherit; font-size: 14px; line-height: 1.2; margin: 0; width: auto; cursor: pointer; border-radius: 8px; border: 1px solid #c9d1da; background: #fff; color: #22303c; box-shadow: none; transform: none; }
  .ttp-kinds button { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 6px 11px; white-space: nowrap; }
  .ttp-kinds button i { color: inherit !important; font-size: 14px !important; margin: 0; padding: 0; }
  .ttp-kinds button small { font-size: 12px; color: #5d6b78; }
  .ttp button:hover { background: #eef4fb; }
  .ttp button:focus-visible { outline: 2px solid #1565c0; outline-offset: 1px; }
  .ttp-kinds button[aria-pressed="true"] { background: #1565c0; border-color: #1565c0; color: #fff; }
  .ttp-kinds button[aria-pressed="true"] small { color: #dbe9f8; }
  .ttp-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px; margin-top: 8px; max-height: 230px; overflow-y: auto; }
  .ttp-list[hidden] { display: none; }
  .ttp-list button { min-height: 44px; padding: 6px 10px; text-align: left; }
  .ttp-list button b { display: block; font-weight: 600; overflow-wrap: anywhere; }
  .ttp-list button span { font-size: 12.5px; color: #5d6b78; }
  .ttp-list button[aria-pressed="true"] { border-color: #1565c0; background: #e3eefa; }
  .ttp-now { margin: 8px 0 0; font-size: 14px; overflow-wrap: anywhere; }`;

  const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

  window.ttTransportPick = function (select, kinds) {
    if (!select) return;
    if (!document.getElementById('ttp-css')) document.head.append(make('style', { id: 'ttp-css', textContent: css }));
    if (select.ttp) select.ttp.remove();

    const people = [...select.options].filter(o => o.dataset.kind);
    const kindOfChosen = () => { const o = select.selectedOptions[0]; return o ? o.dataset.kind || '' : ''; };
    let open = kindOfChosen();                 // the kind whose people are shown
    const row = make('div', { className: 'ttp-kinds' }), list = make('div', { className: 'ttp-list' }), now = make('p', { className: 'ttp-now' });
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Kind of transport'); now.setAttribute('aria-live', 'polite');

    const pick = value => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); };
    const kindButton = (key, label, icon, count, onclick) => {
      const b = make('button', { type: 'button', onclick }, make('i', { className: 'fa-solid ' + icon }), label);
      if (count) b.append(make('small', { textContent: count }));
      b.dataset.kind = key; return b;
    };
    row.append(kindButton('', 'Self', 'fa-user', 0, () => { open = ''; pick('Self'); }));
    kinds.concat({ key: 'all', label: 'All', icon: 'fa-list' }).forEach(k => {
      const n = k.key === 'all' ? people.length : people.filter(o => o.dataset.kind === k.key).length;
      if (n) row.append(kindButton(k.key, k.label, k.icon, n, () => { open = k.key; draw(); list.scrollTop = 0; }));
    });

    function draw() {
      [...row.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === open)));
      list.hidden = !open;
      list.replaceChildren(...people.filter(o => open === 'all' || o.dataset.kind === open).map(o => {
        const b = make('button', { type: 'button', onclick: () => pick(o.value) }, make('b', { textContent: o.dataset.name }), make('span', { textContent: o.dataset.more || '' }));
        b.setAttribute('aria-pressed', String(o.selected)); return b;
      }));
      now.replaceChildren('Chosen: ', make('b', { textContent: select.value || 'Self' }));
    }

    select.ttp = make('div', { className: 'ttp' }, row, list, now);
    select.style.display = 'none';
    select.after(select.ttp);
    select.onchange = draw;
    draw();
  };
})();
