// The first rate list of TT Construction. Once it is changed on /construction/rates the saved one (CnSetting 'rates') is used.
// Rates are for one sq ft of covered area on that floor: ground, 1st, 2nd, 3rd and above. Without GST.
const COMPANY = { name: 'TT Construction', address: 'J-324 Adarsh Colony, opposite Hanuman Mandir, NIT Faridabad', phones: ['9289938816', '9971238816', '8810680117'] };

const DEFAULT = {
  packages: [
    { key: 'labour', name: 'Labour, structure only', material: false, rates: [380, 400, 420, 440], what: 'Digging, steel, shuttering and concrete labour, brick walls, plaster' },
    { key: 'labourfull', name: 'Labour, full house', material: false, rates: [580, 610, 640, 670], what: 'Structure labour, and tiles, electric, plumbing, door and paint labour' },
    { key: 'structure', name: 'Structure with material', material: true, rates: [1450, 1150, 1130, 1110], what: 'Cement, steel, bricks, sand, brick walls, plaster. No finishing' },
    { key: 'basic', name: 'Full house, Basic', material: true, rates: [2050, 1700, 1650, 1600], what: 'Complete house, simple finish' },
    { key: 'standard', name: 'Full house, Standard', material: true, rates: [2700, 2250, 2200, 2150], what: 'Complete house, good brands' },
    { key: 'premium', name: 'Full house, Premium', material: true, rates: [3500, 2900, 2850, 2800], what: 'Complete house, best finish' }
  ],
  works: [
    { name: 'Digging by hand, soft soil', unit: 'cubic ft', labour: 12 },
    { name: 'Steel cutting and binding', unit: 'kg', labour: 8, full: 75 },
    { name: 'Shuttering, plain', unit: 'sq ft', labour: 45 },
    { name: 'Concrete slab 5 inch, with steel and shuttering', unit: 'sq ft', labour: 90, full: 260 },
    { name: 'Brick wall 9 inch', unit: 'sq ft', labour: 55, full: 150 },
    { name: 'Brick wall 4.5 inch', unit: 'sq ft', labour: 40, full: 100 },
    { name: 'Plaster inside, 12 mm', unit: 'sq ft', labour: 22, full: 40 },
    { name: 'Plaster ceiling', unit: 'sq ft', labour: 24, full: 34 },
    { name: 'Plaster outside, double coat', unit: 'sq ft', labour: 30, full: 55 },
    { name: 'Floor and wall tiles (tile up to ₹60 a sq ft)', unit: 'sq ft', labour: 45, full: 120 },
    { name: 'Paint inside, putty, primer, 2 coats', unit: 'sq ft', labour: 14, full: 30 },
    { name: 'Paint outside', unit: 'sq ft', labour: 16, full: 25 },
    { name: 'Electric, light or fan point', unit: 'point', labour: 200, full: 650 },
    { name: 'Electric, AC point', unit: 'point', full: 1000 },
    { name: 'Plumbing point', unit: 'point', labour: 600 },
    { name: 'Bathroom waterproofing', unit: 'bathroom', full: 15000 },
    { name: 'Boundary wall', unit: 'running ft', full: 1200 },
    { name: 'Mason', unit: 'day', labour: 1000 },
    { name: 'Helper', unit: 'day', labour: 650 }
  ],
  // what comes in the full house: Basic, Standard, Premium
  spec: [
    ['Cement and steel', 'Good local brand, Fe500D steel', 'UltraTech or Ambuja, Tata or JSW steel', 'UltraTech or Ambuja, Tata or JSW steel'],
    ['Floor tiles', 'Up to ₹45 a sq ft', 'Up to ₹75 a sq ft', 'Marble or tiles up to ₹150 a sq ft'],
    ['Bathroom fittings', 'Simple ISI brand', 'Jaquar or same class', 'Jaquar top range or Kohler class'],
    ['Doors and windows', 'Flush doors, steel windows', 'Laminated doors, aluminium or uPVC', 'Solid wood doors, uPVC or system windows'],
    ['Paint', 'Distemper inside, weather coat outside', 'Putty and premium emulsion', 'Putty and luxury emulsion'],
    ['Electric', 'ISI wire and switches', 'Havells or Polycab, modular switches', 'Havells or Polycab, designer switches']
  ],
  // percent of the contract asked when the stage is done. "Slabs" is divided equally over the floors.
  stages: [
    { name: 'Advance with the order', percent: 10 }, { name: 'Foundation complete', percent: 15 }, { name: 'Slabs', percent: 35, eachFloor: true },
    { name: 'Brick walls and plaster', percent: 15 }, { name: 'Tiles, electric and plumbing', percent: 15 }, { name: 'Handover', percent: 10 }
  ],
  notIncluded: ['Drawings, map approval and fees', 'Basement, lift, borewell, water tank', 'Modular kitchen, AC, false ceiling, furniture', 'Boundary wall and gate'],
  notIncludedLabour: ['All material', 'Shuttering and scaffolding hire', 'Water and electricity at site', 'Drawings, map approval and fees'],
  draft: true
};
const FLOORS = ['Ground floor', '1st floor', '2nd floor', '3rd floor', '4th floor', '5th floor'];
const rateFor = (p, floor) => p.rates[Math.min(floor, p.rates.length - 1)];

// The stages of a contract in rupees. What rounding leaves over goes to the last one, so they always add up.
function stagesOf(rates, contract, floors) {
  const out = [], n = Math.max(1, floors || 1);
  rates.stages.forEach(s => {
    if (s.eachFloor && n > 1) for (let i = 0; i < n; i++) out.push({ name: 'Slab ' + (i + 1) + ' of ' + n, percent: s.percent / n });
    else out.push({ name: s.eachFloor ? 'Slab' : s.name, percent: s.percent });
  });
  let left = contract;
  return out.map((s, i) => { const amount = i === out.length - 1 ? Math.round(left * 100) / 100 : Math.round(contract * s.percent / 100); left -= amount; return { name: s.name, amount }; });
}
module.exports = { COMPANY, DEFAULT, FLOORS, rateFor, stagesOf };
