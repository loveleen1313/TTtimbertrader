// Kinds of transport (rickshaw, auto, tractor…), so a driver can be chosen by kind instead of from
// one long list. The kind set on the Transport page wins; without one it is read from the name,
// because most names already say it ("Madan Tractor", "Sunil Ric", "Harpal Auto").
// The first kind whose words are in the name is used: "Subhash Auto Rickshaw" is an auto.
const KINDS = [
  { key: 'auto', label: 'Auto', icon: 'fa-taxi', words: /\bautos?\b/i },
  { key: 'tractor', label: 'Tractor', icon: 'fa-tractor', words: /\b(tractor|tracter|trector|trolley|trolly)\b/i },
  { key: 'bolero', label: 'Bolero / Pickup', icon: 'fa-truck-pickup', words: /\b(bolero|bulero|pick ?up|chh?ota hathi|tata ace)\b/i },
  { key: 'truck', label: 'Truck / Tempo', icon: 'fa-truck', words: /\b(truck|tempo|canter|eicher)\b/i },
  { key: 'buggi', label: 'Buggi', icon: 'fa-horse', words: /\bbugg?(i|y|ie)\b/i },
  { key: 'rickshaw', label: 'Rickshaw', icon: 'fa-bicycle', words: /\b(ric|rick|ri(c|k|ck)sh?a\w*|e[ -]?cart)\b/i },
];
const OTHER = { key: 'other', label: 'Other', icon: 'fa-ellipsis' };
// Order of the buttons
const LIST = ['rickshaw', 'auto', 'tractor', 'bolero', 'truck', 'buggi'].map(k => KINDS.find(x => x.key === k)).concat(OTHER)
  .map(({ key, label, icon }) => ({ key, label, icon }));
const KEYS = LIST.map(k => k.key);

const fromName = name => (KINDS.find(k => k.words.test(String(name || ''))) || OTHER).key;
const kindOf = t => (KEYS.includes(t.kind) ? t.kind : fromName(t.name));
// The text saved on the receipt
const infoOf = t => [t.name, t.phoneNumber, t.plateNumber].filter(Boolean).join(' - ');

module.exports = { LIST, KEYS, fromName, kindOf, infoOf };
