// Areas we deliver to, most used first (counted on the old receipts), with the other ways people write them.
// Used by the area box on the new receipt page (address-boxes.js) and by the server (routes/address.js).
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.TTAreas = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const LIST = [
    ['SGM Nagar', 'SGM', 'SGN Nagar', 'SGM Nagr', 'Sanjay Gandhi Memorial Nagar'],
    ['Sector 21D', '21D'], ['Sector 21C', '21C'], ['Sector 21B', '21B'], ['Sector 21A', '21A'],
    ['Adarsh Colony', 'Adrsh Colony', 'Adrash Colony', 'Aadarsh Colony', 'Aadrash Colony', 'Aadrsh Colony', 'Adresh Colony', 'Adarash Colony', 'Aadasrh Colony'],
    ['Gandhi Colony'], ['Ankhir', 'Ankhir Village', 'Vill Ankhir', 'Ankhirn'],
    ['Fatehpur Chandila', 'Fathehpur Chandila', 'Fatehpur', 'Fathehpur'],
    ['Mewla Maharajpur', 'Mewla Mahrajpur', 'Newla Mahrajpur', 'Newla Maharajpur', 'Mewla Maharaj', 'Mewla Maharaj Pur', 'Mewla'],
    ['Patel Chowk'], ['Sector 46'], ['Badkhal', 'Badhkal', 'Badkhal Village'], ['Sector 48'], ['Sainik Colony', 'Sanik Colony'],
    ['Indra Enclave', 'Indra Inclave', 'Indira Enclave', 'Indra Enclve'], ['Sector 49'], ['NIT 5', '5 No', 'NIT No 5'], ['Sector 45'], ['Sharma Chowk'],
    ['Jawahar Colony'], ['Dabua Colony', 'Dabua'], ['Kanha Dairy'], ['Badkhal Pali Road', 'Badhkal Pali Road'], ['Friends Colony', 'Friend Colony'],
    ['Indra Gandhi Colony', 'Indira Gandhi Colony'], ['Rahul Colony'], ['Sanjay Colony'], ['Housing Board Colony', 'HB Colony', 'Housing Board'],
    ['Radhe Radhe Chowk', 'Radhe Chowk', 'Radha Chowk'], ['Jamai Colony'], ['New Colony'], ['Saran Chowk'], ['Raja Chowk'], ['Kodhi Colony', 'Kodi Colony', 'Khodi Colony'],
    ['Krishna Colony'], ['Bhagat Singh Colony', 'Bhagata Singh Colony'], ['Fruit Garden', 'Fruite Garden'], ['Sant Nagar', 'Shant Nagar'], ['Nehru Colony'],
    ['Sanjay Enclave'], ['Chacha Colony'], ['Badkhal Extension', 'Badhkal Extension'], ['Dabua Pali Road'], ['Marble Market', 'Patthar Market'], ['Mumfali Chowk'], ['Kalyan Puri'],
    ['Anangpur'], ['Bhakri'], ['Pali'], ['Old Faridabad', 'Old FBD'], ['Ajronda'], ['Hardware Chowk'], ['Badkhal Chowk', 'Badhkal Chowk'], ['Marathi Colony'], ['Dhoj'], ['Ballabgarh', 'Ballabhgarh'],
  ].map(([name, ...other]) => ({ name, other }));
  const has = new Set(LIST.map(a => a.name)), add = (name, ...other) => { if (!has.has(name)) { has.add(name); LIST.push({ name, other }); } };
  for (let n = 1; n <= 5; n++) add('NIT ' + n, 'NIT No ' + n, n + ' No');
  add('Sector 15A', '15A');
  for (let n = 2; n <= 91; n++) add('Sector ' + n);
  LIST.forEach(a => { const m = /^Sector (\w+)$/.exec(a.name); if (m) a.other.push('Sec ' + m[1]); });

  const key = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const tidy = s => String(s || '').replace(/\s+/g, ' ').replace(/^[\s,/.-]+|[\s,/-]+$/g, '');
  const cap = s => tidy(s).toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (m, b, c) => b + c.toUpperCase());

  // "adrsh colony" → "Adarsh Colony"; an area not in the list is kept as typed (first letters capital)
  function area(text, more) {
    const k = key(text);
    if (!k) return '';
    const found = LIST.concat((more || []).map(name => ({ name, other: [] }))).find(a => key(a.name) === k || a.other.some(o => key(o) === k));
    return found ? found.name : cap(text);
  }

  // House, nearby, area → the one line written on bills and slips
  const line = p => { const s = [p.house, p.near, p.area].map(tidy).filter(Boolean).join(', '); return s.charAt(0).toUpperCase() + s.slice(1); };

  // An old one-line address → the 3 boxes. Only a first guess: the person on the page checks it.
  function split(text) {
    let rest = tidy(text).replace(/[\s,-]*\b(FBD|FB D|FARIDABAD|FARIDABD)\b\.?/gi, ' '), found = '';
    const ways = LIST.flatMap(a => [a.name, ...a.other].map(w => ({ w, name: a.name }))).filter(x => key(x.w).length > 2 && !/^\d No$/.test(x.w)).sort((a, b) => key(b.w).length - key(a.w).length);
    for (const x of ways) {
      const re = new RegExp((/^\d/.test(x.w) ? '(^|[^A-Z0-9])' : '(^|[^A-Z])') + '(?:VILL(?:AGE)?[\\s.-]*)?' + x.w.split(' ').join('[\\s.,/-]*').replace(/(\d)([A-D])\b/, '$1[\\s-]*$2') + '(?![A-Z0-9])', 'i');
      if (re.test(rest)) { rest = rest.replace(re, '$1 '); found = x.name; break; }
    }
    // Our short forms: 3F-54 is in NIT 3, 5E/19 in NIT 5, and FCA numbers are in SGM Nagar
    if (!found) {
      const nit = /(?:^|[^A-Z0-9])([1-5])(?!ND|RD|ST|TH|FT|NO)[A-Z]{1,2}[\s/-]*\d/i.exec(rest);
      if (/(^|[^A-Z])FCA(?![A-Z])/i.test(rest)) found = 'SGM Nagar';
      else if (nit) { found = 'NIT ' + nit[1]; rest = rest.replace(/[\s,/-]*\bNIT\b/i, ''); }
    }
    let near = '';
    const m = /(^|[\s,/-])((?:\S+ (?:WALI|VALI) GALI|\d+ ?(?:FT|FEE?T) R(?:OA)?D|NEAR|NR|OPP|OPPOSITE|BEHIND|BACK ?SIDE|GALI|GALLI|STREET)\b.*)$/i.exec(rest);
    if (m) { near = m[2]; rest = rest.slice(0, m.index); }
    // "22FT ROAD HNO-1433": the house number goes to its own box
    const no = /[\s,]*\bH\.? ?NO\b[\s.:-]*[A-Z0-9/-]*\d[A-Z0-9/-]*/i.exec(near);
    if (no && !tidy(rest)) { rest = no[0]; near = near.replace(no[0], ' '); }
    // a place without any number is not a house number
    if (!near && rest && !/\d/.test(rest)) { near = rest; rest = ''; }
    return { house: tidy(rest), near: tidy(near), area: found };
  }

  // The same place written with more detail (not another site): same house number, or no house number and the
  // same nearby place, in the same area or with the area now filled in
  function samePlace(was, now) {
    const e = k => key(was[k]) === key(now[k]);
    return (!key(was.area) || e('area')) && (key(was.house) ? e('house') : !!key(was.near) && !key(now.house) && e('near'));
  }

  // Slightly wrong spelling: letters to change, against the start of the name
  function far(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    return Math.min(...row);
  }
  function suggest(text, more, max = 6) {
    const k = key(text);
    if (!k) return [];
    const all = LIST.concat((more || []).map(name => ({ name, other: [] })));
    return all.map((a, i) => {
      let s = 9;
      [a.name, ...a.other].forEach(w => {
        const q = key(w);
        if (q === k) s = Math.min(s, 0); else if (q.startsWith(k)) s = Math.min(s, 1);
        else if (w.split(' ').some((x, n) => n && key(w.split(' ').slice(n).join('')).startsWith(k))) s = Math.min(s, 2);
        else if (k.length > 3 && !/\d/.test(k) && far(k, q) <= (k.length > 6 ? 2 : 1)) s = Math.min(s, 3);
      });
      return { name: a.name, s, i };
    }).filter(x => x.s < 9).sort((a, b) => a.s - b.s || a.i - b.i).slice(0, max).map(x => x.name);
  }
  return { LIST, key, tidy, area, line, split, samePlace, suggest };
});
