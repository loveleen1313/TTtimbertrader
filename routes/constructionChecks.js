// What to check at every stage of a house, and the days of fresh concrete.
// Days: IS 456 clause 11.3 (shuttering) and 13.5 (watering). PPC and other blended cement gets strength slowly, so it waits half as long again.
// The engineer of the site has the last word.
const CHECKS = [
  ['Before digging', ['Plot measured, corners marked and agreed with the customer', 'Approved map is at the site', 'Soil looked at by the engineer', 'Electric wires, water and sewer lines found']],
  ['Foundation', ['Depth and width as on the drawing', 'Bottom is hard, level and dry', 'Anti-termite spray done', 'PCC laid', 'Steel size and distance checked, 50 mm cover blocks', 'Column bars straight and tied', 'Plinth level above the road', 'Damp proof course laid']],
  ['Columns and beams', ['Steel checked before closing the shuttering', 'Columns in plumb', 'Cover blocks 40 mm on columns, 25 mm on beams', 'Vibrator used', 'No honeycomb after opening', 'Wet sacks on the columns']],
  ['Slab', ['Props straight, on firm base, tied', 'Shuttering level and no gaps', 'Steel size and distance checked, 20 mm cover blocks', 'Electric pipes and fan boxes fixed', 'Sunk bathrooms and openings checked', 'Thickness marked', 'Cubes filled for testing', 'Water standing on the slab from the next day']],
  ['Brick walls', ['Bricks soaked in water', 'Plumb and line checked', 'Joints not more than 10 mm', 'Not more than 1.5 m high in a day', 'Lintels above doors and windows', 'Watered 7 days']],
  ['Pipes, wires and plaster', ['Water pipes pressure tested before plaster', 'Chicken mesh where wall meets column', 'Plaster thickness and plumb checked', 'Watered 7 days']],
  ['Waterproofing', ['Bathrooms: water held 24 hours, no leak below', 'Roof: slope to the pipe, water held 24 hours', 'Water tank holds without leak']],
  ['Tiles, doors and paint', ['No hollow sound under the tiles', 'Slope to the drain in bathrooms and balconies', 'Doors and windows close well', 'Walls dry before putty', 'Every light, fan and socket tried', 'Earthing and RCCB tried']],
  ['Handover', ['Every tap and drain tried', 'Roof and drains clean', 'Small faults written down and repaired', 'Keys, bills and warranty cards given', 'Electric and pipe drawings or photos given']]
];
const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// One day of concreting: until when it needs water, and when the shuttering may be opened
function concreteDays(p) {
  const slow = p.cement === 'ppc', k = slow ? 1.5 : 1, at = n => addDays(p.day, Math.ceil(n * k)), water = addDays(p.day, slow ? 14 : 10);
  if (p.kind !== 'slab') return { water, steps: [['Open the sides', addDays(p.day, slow ? 2 : 1)]] };
  return { water, steps: [['Props under the slab', at(p.wide ? 14 : 7)], ['Props under beams', at(p.wide ? 21 : 14)]] };
}
// Usual material for 1,000 sq ft of covered area, from foundation to plaster
const MATERIAL = [['Cement', 'bags', 400], ['Steel (saria)', 'kg', 4000], ['Bricks', 'pieces', 9000], ['Sand', 'cubic ft', 1400], ['Stone 20 mm (rodi)', 'cubic ft', 1300]];
const materialNeed = area => MATERIAL.map(([name, unit, n]) => ({ name, unit, qty: Math.round(n * (area || 0) / 1000 / 10) * 10 }));
module.exports = { CHECKS, concreteDays, materialNeed };
