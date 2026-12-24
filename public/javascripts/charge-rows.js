// Additional charges on a receipt: + Transport, + Labour, + Item, + Old due, + Other. Each adds one line.
// For transport the line asks who drove, what he gets and whether he was paid now.
//   ttCharges(box, page, { transport, start, single })
//     page       what the server gives (routes/charges.js forPage)
//     transport  function giving the transport chosen on the receipt ("Harpal Auto - 98…"), to fill in the driver
//     start      a charge to edit; single = only this one line, no + buttons
(function () {
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids.filter(k => k != null)); return e; };
  const icon = i => el('i', { className: 'fa-solid ' + i, ariaHidden: 'true' });
  const number = v => { const t = String(v).replace(/[,₹\s]/g, ''); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
  const rs = n => '₹' + n.toLocaleString('en-IN');
  let no = 0;

  window.ttCharges = function (box, page, opt) {
    opt = opt || {};
    const byId = new Map(page.drivers.map(d => [d.id, d])), rows = el('div', { className: 'cg-rows' }), listId = 'cgItems' + (++no);
    box.classList.add('cg');
    const field = (label, input, cls) => el('label', { className: 'cg-f ' + (cls || '') }, el('span', { textContent: label }), input);
    const hidden = (name, value) => el('input', { type: 'hidden', name, value: value || '' });
    const chosenDriver = () => { const t = (opt.transport ? opt.transport() : '') || ''; const d = page.drivers.find(x => x.info && x.info.toLowerCase() === t.trim().toLowerCase()); return d ? d.id : ''; };

    function driverSelect(value) {
      const s = el('select', { name: 'chargeDriver[]', required: true }, el('option', { value: '', textContent: 'Choose…' }));
      page.transports.forEach(k => {
        const l = page.drivers.filter(d => d.kind === k.key); if (!l.length) return;
        s.append(el('optgroup', { label: k.label }, ...l.map(d => el('option', { value: d.id, textContent: d.name + (d.ours ? ' (ours)' : '') }))));
      });
      s.append(el('optgroup', { label: 'Not in the list' }, el('option', { value: 'other', textContent: 'Another driver' }), el('option', { value: 'own', textContent: 'Our own, nobody to pay' })));
      s.value = value || ''; return s;
    }

    function add(kind, v) {
      v = v || {};
      const K = page.kinds.find(k => k.key === kind), n = ++no, row = el('div', { className: 'cg-row' });
      const name = el('input', { type: 'text', name: 'Additionalchargesname[]', maxLength: 120, required: true, autocomplete: 'off', value: v.name || '' });
      const amount = el('input', { type: 'text', name: 'AdditionalchargesAmount[]', inputMode: 'decimal', required: true, autocomplete: 'off', placeholder: '₹', value: v.cost || '' });
      const parts = [], note = el('p', { className: 'cg-note' }); note.setAttribute('aria-live', 'polite');
      const checkNumber = i => i.addEventListener('input', () => i.setCustomValidity(i.value.trim() === '' || number(i.value) >= 0 ? '' : 'Please write a number'));
      checkNumber(amount);

      if (kind === 'transport') {
        const driver = driverSelect(v.driver || (v.own ? 'own' : v.name ? 'other' : chosenDriver()));
        const fare = el('input', { type: 'text', name: 'chargeFare[]', inputMode: 'decimal', autocomplete: 'off', placeholder: '₹', value: v.fare != null ? v.fare : '' });
        checkNumber(fare);
        const usual = () => { const d = byId.get(driver.value), a = number(amount.value); if (!(a >= 0)) return ''; return !d || !d.ours ? a : d.part > 0 ? Math.round(a / d.part) : 0; };
        let ownFare = v.fare != null && v.fare !== usual(), ownName = !!v.name;
        const pay = hidden('chargePay[]', ''), seg = el('div', { className: 'cg-seg' });
        seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'Is the driver paid?');
        [['cash', 'Cash'], ['paytm', 'Paytm'], ['later', 'Later']].forEach(([value, text]) => seg.append(el('label', {}, el('input', { type: 'radio', name: 'cgPay' + n, value, required: true, onchange: () => { pay.value = value; show(); } }), el('span', { textContent: text }))));
        const payBox = el('div', { className: 'cg-f cg-pay' }, el('span', { textContent: 'Pay the driver' }), seg), fareBox = field('Driver gets', fare, 'cg-s');
        const got = hidden('chargeGot[]', v.got), gotSeg = el('div', { className: 'cg-seg' });
        gotSeg.setAttribute('role', 'radiogroup'); gotSeg.setAttribute('aria-label', 'Is the fare received from the customer?');
        [['got', 'Received'], ['site', 'At site'], ['bill', 'In bill']].forEach(([value, text]) => gotSeg.append(el('label', {}, el('input', { type: 'radio', name: 'cgGot' + n, value, required: !opt.single, checked: v.got === value, onchange: () => { got.value = value; show(); } }), el('span', { textContent: text }))));
        const nameBox = field('On the bill', name, 'cg-m'), gotBox = el('div', { className: 'cg-f cg-pay' }, el('span', { textContent: 'Fare from the customer' }), gotSeg);
        const show = () => {
          const d = byId.get(driver.value), own = driver.value === 'own', get = number(fare.value), a = number(amount.value);
          fareBox.hidden = own; fare.disabled = false; if (own) { fare.value = ''; pay.value = ''; }
          const site = got.value === 'site' && !own;   // the fare is the driver's: he takes it from the customer and keeps it
          const ask = !own && !site && !opt.single && !(get === 0);
          nameBox.hidden = site;
          payBox.hidden = !ask; seg.querySelectorAll('input').forEach(r => { r.disabled = !ask; });
          if (!ask) pay.value = ''; else { const c = seg.querySelector('input:checked'); pay.value = c ? c.value : ''; }
          const who = d ? d.name : 'the driver', our = Math.round((a - get) * 100) / 100;
          note.textContent = !(a > 0) ? '' : own ? 'Customer pays ' + rs(a) + '. All of it is ours.' + (got.value === 'site' ? ' The slip says to take it at the site and bring it to the shop.' : '')
            : !(get >= 0) ? '' : site ? (d ? d.name : 'The driver') + ' takes ' + rs(a) + ' at the site' + (our > 0 ? ': ' + rs(get) + ' is his, ' + rs(our) + ' is for us' : ' and keeps it') + '. It is not on the bill. If he does not get it, press "Did not get it" later.' : 'Customer pays ' + rs(a) + (a > get ? ', ' + rs(Math.round((a - get) * 100) / 100) + ' is ours' : '') + '. ' + (get === 0 ? '' : pay.value === 'cash' ? rs(get) + ' goes out of your cash now.' : pay.value === 'paytm' ? rs(get) + ' goes out by Paytm now.' : pay.value === 'later' ? rs(get) + ' is added to what we have to give ' + who + '.' : '');
        };
        const fill = () => {
          const d = byId.get(driver.value), k = d && page.transports.find(t => t.key === d.kind);
          if (!ownName) name.value = (k && k.key !== 'other' ? k.label.split(' /')[0] : 'Transport') + ' due ' + page.today;
          if (!ownFare) fare.value = usual();
          show();
        };
        driver.addEventListener('change', () => { ownFare = false; fill(); }); amount.addEventListener('input', fill);
        fare.addEventListener('input', () => { ownFare = fare.value.trim() !== ''; show(); }); fare.addEventListener('blur', fill);
        name.addEventListener('input', () => { ownName = name.value.trim() !== ''; });
        parts.push(field('Driver', driver, 'cg-m'), field('Customer pays', amount, 'cg-s'), gotBox, fareBox, payBox, nameBox, hidden('chargeQty[]'), pay, got);
        fill();
      } else {
        const hint = { labour: 'Labour loading, fitting…', item: 'Blade, rope, key…', due: 'Old due of which receipt', other: 'What for' }[kind];
        name.placeholder = hint; if (kind === 'item') name.setAttribute('list', listId);
        const qty = kind === 'item' ? el('input', { type: 'text', name: 'chargeQty[]', inputMode: 'decimal', autocomplete: 'off', placeholder: 'pcs', value: v.qty || '' }) : null;
        if (qty) checkNumber(qty);
        parts.push(field(kind === 'item' ? 'Item' : 'On the bill', name, 'cg-l'), qty ? field('Pieces', qty, 'cg-s') : hidden('chargeQty[]'), field('Customer pays', amount, 'cg-s'), hidden('chargeDriver[]'), hidden('chargeFare[]'), hidden('chargePay[]'), hidden('chargeGot[]'));
      }
      const x = opt.single ? null : el('button', { type: 'button', className: 'cg-x', title: 'Remove this line', ariaLabel: 'Remove this line', onclick: () => { row.remove(); changed(); } }, icon('fa-xmark'));
      row.append(el('div', { className: 'cg-head' }, el('b', {}, icon(K.icon), ' ' + K.label), x), hidden('chargeKind[]', kind), el('div', { className: 'cg-fields' }, ...parts), note);
      rows.append(row); changed(row);
      return row;
    }

    const changed = row => { if (opt.changed) opt.changed(rows.children.length, row); };
    box.append(rows, el('datalist', { id: listId }, ...page.items.map(i => el('option', { value: i }))));
    if (opt.single) { add(opt.start.kind, opt.start); return; }
    const bar = el('div', { className: 'cg-add' });
    page.kinds.forEach(k => bar.append(el('button', { type: 'button', onclick: () => { const r = add(k.key), f = [...r.querySelectorAll('select, input:not([type=hidden])')].find(i => !i.value); if (f) f.focus(); } }, icon('fa-plus'), k.label)));
    box.append(bar);
  };
})();
