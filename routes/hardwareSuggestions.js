// What Claude suggests TT Hardware should stock (page /hardware/suggested, only Loveleen: see 'hardwarePlan' in access.js).
// Row: [id, name, unit, first quantity, rough buying price per unit, why]. Never change an id: the Yes/No answers are saved by it.
// The prices are only guesses to plan the money, until a wholesaler's price is written on the page.
// The counts come from TT's own records: rentals 22 Jun to 22 Dec 2026, sales Nov 2025 to Dec 2026.
const GROUPS = [
  { id: 'breaker', title: 'Breaker and drill parts', icon: 'fa-screwdriver', phase: 1,
    why: 'Your most rented machine: breakers went out 373 times in 6 months. Every one of them needs chisels.',
    items: [
      ['chisel-small-point', 'Breaker Chisel Pointed, Small (5–9 kg machine)', 'pcs', 25, 220, 'The 9 kg breaker is your most rented size'],
      ['chisel-small-flat', 'Breaker Chisel Flat, Small (5–9 kg machine)', 'pcs', 15, 230, 'For tiles and plaster'],
      ['chisel-big-point', 'Breaker Chisel Pointed, Big (16–22 kg machine)', 'pcs', 20, 380, 'For lanter and RCC'],
      ['chisel-big-flat', 'Breaker Chisel Flat, Big (16–22 kg machine)', 'pcs', 10, 400, 'For floors and brick walls'],
      ['bit-6', 'Hammer Drill Bit 6 mm', 'pcs', 30, 30, 'For small plugs'],
      ['bit-8', 'Hammer Drill Bit 8 mm', 'pcs', 40, 35, 'Common size'],
      ['bit-10', 'Hammer Drill Bit 10 mm', 'pcs', 40, 40, 'Common size'],
      ['bit-12', 'Hammer Drill Bit 12 mm', 'pcs', 30, 50, 'Customers already take 12 mm bits with your drill'],
      ['bit-16', 'Hammer Drill Bit 16 mm', 'pcs', 15, 90, 'For anchor bolts'],
      ['carbon-brush', 'Carbon Brush (sizes of your machines)', 'pair', 30, 40, 'Your own machines need them too'],
      ['grease', 'Machine Grease, Small Tube', 'pcs', 15, 60, 'For breakers and drills']
    ] },
  { id: 'discs', title: 'Cutting blades and discs', icon: 'fa-compact-disc', phase: 1,
    why: 'Grinders went out 104 times and stone cutters 96 times in 6 months. Blades wear out, so people come back.',
    items: [
      ['cut-4', 'Metal Cutting Disc 4 inch', 'pcs', 300, 14, 'Used up fast, sells in packets'],
      ['grind-4', 'Grinding Disc 4 inch', 'pcs', 60, 25, 'For welding work'],
      ['flap-4', 'Flap Disc 4 inch', 'pcs', 50, 28, 'For smooth finishing'],
      ['diamond-4', 'Diamond Blade 4 inch (stone and tile)', 'pcs', 50, 90, 'For your stone cutters'],
      ['diamond-5', 'Diamond Blade 5 inch', 'pcs', 20, 160, 'For bigger cutters'],
      ['wood-4', 'Wood Cutting Blade 4 inch', 'pcs', 15, 90, 'For shuttering workers'],
      ['chop-14', 'Cut-off Wheel 14 inch', 'pcs', 15, 130, 'For steel cutting machines'],
      ['hacksaw', 'Hacksaw Blade', 'pcs', 100, 10, 'Small daily item']
    ] },
  { id: 'hand', title: 'Hand tools for mistri and labour', icon: 'fa-hammer', phase: 1,
    why: 'You already rent and sell these: kassi rented 121 times, tasla 108, channa 94, hammers 87 in 6 months.',
    items: [
      ['tasla', 'Tasla', 'pcs', 30, 180, 'Sold 31 times at TT already'],
      ['kassi', 'Kassi', 'pcs', 20, 220, 'Sold 23 times at TT already'],
      ['channa', 'Channa (sieve)', 'pcs', 12, 300, 'Sold 23 times at TT already'],
      ['dasta', 'Dasta (wooden handle)', 'pcs', 40, 50, 'Sold 37 times at TT already'],
      ['chenni', 'Chenni', 'pcs', 20, 70, 'Sold 12 times at TT, rented 59 times in 6 months'],
      ['karni', 'Karni', 'pcs', 20, 90, 'Every mistri needs one'],
      ['gurmala', 'Gurmala (plaster float)', 'pcs', 12, 120, 'For plaster work'],
      ['hammer-1', 'Hammer 1 kg with Handle', 'pcs', 12, 220, 'Hammers went out 87 times in 6 months'],
      ['hammer-2', 'Hammer 2 kg with Handle', 'pcs', 8, 380, 'For breaking work'],
      ['tape-5', 'Measuring Tape 5 m', 'pcs', 24, 90, 'Easy counter sale'],
      ['level-12', 'Spirit Level 12 inch', 'pcs', 8, 180, 'For mistri and tile workers'],
      ['sahul', 'Sahul (plumb bob)', 'pcs', 8, 120, 'For brick work'],
      ['sutli', 'Line Dori (mason thread)', 'roll', 40, 20, 'Cheap and always needed'],
      ['pliers', 'Plier 8 inch', 'pcs', 10, 170, 'For all workers'],
      ['screwdriver', 'Screwdriver 2 in 1', 'pcs', 15, 60, 'Easy counter sale'],
      ['spanner-set', 'Spanner Set (chabi, 6 to 22 mm)', 'set', 6, 350, 'For fitting work and machines'],
      ['allen-set', 'Allen Key Set', 'set', 10, 80, 'Grinders and drills need them'],
      ['hand-saw', 'Hand Saw (aari) 18 inch', 'pcs', 8, 180, 'For balli, pattie and shuttering'],
      ['cutter-knife', 'Cutter Knife', 'pcs', 20, 25, 'Easy counter sale'],
      ['pipe-wrench', 'Pipe Wrench 14 inch', 'pcs', 4, 350, 'For plumbers']
    ] },
  { id: 'bolts', title: 'Screws, nut bolts and fixing', icon: 'fa-screwdriver-wrench', phase: 1,
    why: 'These go with the drills, grinders and scaffolding you rent. Small price, but people come back again and again.',
    items: [
      ['nut-bolt', 'Nut Bolt with Washer, Mixed (6 to 12 mm)', 'kg', 40, 95, 'Sell by weight or by piece. Farma customers need them too'],
      ['washer', 'Washers, Mixed', 'kg', 8, 110, 'Goes with nut bolts'],
      ['anchor-bolt', 'Anchor Bolt 10 and 12 mm', 'pcs', 100, 12, 'Goes with 12 and 16 mm drill bits'],
      ['wood-screw', 'Wood Screws, Mixed (pech)', 'box', 20, 90, 'For carpenters'],
      ['self-tapping', 'Self-tapping Screws for Tin Sheet', 'pkt', 15, 150, 'For sheds and steel work'],
      ['cable-tie', 'Cable Ties, Mixed', 'pkt', 25, 45, 'For electricians and green net'],
      ['pipe-clamp', 'Pipe Clamps, Mixed', 'pcs', 150, 5, 'For plumbers'],
      ['pvc-solvent', 'PVC Pipe Solvent, Small', 'pcs', 20, 45, 'For joining pipes'],
      ['epoxy-glue', 'Strong Glue, 2 Tubes (like Araldite)', 'pcs', 15, 90, 'For stone, metal and wood'],
      ['masking-tape', 'Masking Tape 1 inch', 'pcs', 40, 22, 'For paint workers']
    ] },
  { id: 'rope', title: 'Rope and safety', icon: 'fa-helmet-safety', phase: 1,
    why: 'Rope is moving to this shop: sold about 125 times at TT. Zulla customers need belts and helmets too.',
    items: [
      ['rope', 'Rope, Loose (8 to 12 mm)', 'kg', 60, 170, 'Sell by weight, or cut into 65 ft pieces'],
      ['helmet', 'Safety Helmet', 'pcs', 30, 90, 'For site workers'],
      ['belt', 'Safety Belt Full Body', 'pcs', 6, 480, 'For zulla and height work'],
      ['gloves', 'Hand Gloves', 'pair', 100, 25, 'Sell with every breaker and grinder'],
      ['goggles', 'Safety Goggles', 'pcs', 30, 35, 'Sell with every grinder'],
      ['mask', 'Dust Mask', 'pcs', 100, 8, 'Keep on the counter'],
      ['gumboot', 'Gumboots', 'pair', 12, 280, 'For lanter work. Sizes 7 to 10'],
      ['tarpaulin', 'Tirpal 12 × 18 ft', 'pcs', 8, 500, 'More in the rainy season']
    ] },
  { id: 'nails', title: 'Nails, wire and shuttering', icon: 'fa-thumbtack', phase: 1,
    why: 'People who rent your farma plates, balli and pattie need nails and wire for the same job.',
    items: [
      ['nails', 'Wire Nails 1.5 to 4 inch', 'kg', 60, 75, 'Buy 4 sizes, 15 kg each'],
      ['binding-wire', 'Binding Wire', 'kg', 50, 72, 'For sariya and shuttering'],
      ['concrete-nails', 'Concrete Nails', 'box', 20, 60, 'For walls'],
      ['shutter-oil', 'Shuttering Oil 5 litre', 'pcs', 6, 350, 'For the farma plates you rent'],
      ['welding-rod', 'Welding Rods 3.15 mm', 'pkt', 15, 260, 'Goes with cutting and grinding discs'],
      ['wire-mesh', 'Wire Mesh (jali) for Plaster', 'roll', 6, 450, 'For joints of wall and pillar'],
      ['chain', 'Steel Chain, Loose', 'kg', 15, 120, 'For gates and lifting'],
      ['bucket', 'Mason Bucket (balti)', 'pcs', 20, 90, 'For mistri and site work']
    ] },
  { id: 'daily', title: 'Daily small items', icon: 'fa-basket-shopping', phase: 1,
    why: 'Homes and small workers buy these every day. They bring people into the shop.',
    items: [
      ['gypsum-screw', 'Black Screws for POP Board (1, 1.5, 2 inch)', 'box', 20, 130, 'POP ghodi went out 55 times in 6 months'],
      ['plugs', 'Wall Plugs (gitti)', 'pkt', 40, 25, 'Goes with drill bits and screws'],
      ['teflon', 'Teflon Tape', 'pcs', 100, 8, 'Every plumber needs it'],
      ['elec-tape', 'Electric Tape', 'pcs', 100, 9, 'Every electrician needs it'],
      ['mseal', 'Epoxy Putty 100 g (like M-Seal)', 'pcs', 40, 30, 'For leaks'],
      ['quick-glue', 'Quick Glue (like Fevikwik)', 'pcs', 100, 5, 'Keep on the counter'],
      ['wood-glue', 'Wood Glue 1 kg (like Fevicol)', 'pcs', 12, 300, 'For carpenters'],
      ['silicone', 'Silicone Tube', 'pcs', 20, 140, 'For bathroom and glass'],
      ['white-cement', 'White Cement 1 kg', 'pkt', 30, 28, 'For tile gaps'],
      ['sandpaper', 'Sand Paper (mixed numbers)', 'sheet', 150, 8, 'For paint workers'],
      ['brush', 'Paint Brush 2, 3 and 4 inch', 'pcs', 45, 35, '15 of each size'],
      ['roller', 'Paint Roller 9 inch', 'pcs', 15, 90, 'For paint workers'],
      ['lock', 'Lock 50 mm', 'pcs', 15, 150, 'For homes and sites'],
      ['rust-spray', 'Rust Spray, Small (like WD-40)', 'pcs', 12, 110, 'For machines and locks']
    ] },
  { id: 'doors', title: 'Door and window fittings, start small', icon: 'fa-door-closed', phase: 2,
    why: 'For homes and carpenters. They come in many sizes and finishes, so begin with 2 or 3 sizes only.',
    items: [
      ['hinge', 'Hinges (kabza) 3 and 4 inch', 'pcs', 60, 25, 'Most common sizes'],
      ['tower-bolt', 'Tower Bolt (chitkani) 6 and 8 inch', 'pcs', 30, 45, 'For doors and windows'],
      ['aldrop', 'Aldrop (kundi) 10 inch', 'pcs', 12, 150, 'For main doors'],
      ['door-handle', 'Door Handle', 'pcs', 20, 70, 'Keep one cheap and one good type'],
      ['door-stopper', 'Door Stopper', 'pcs', 15, 60, 'For homes'],
      ['door-closer', 'Door Closer', 'pcs', 3, 650, 'For shops and offices. Keep only a few']
    ] },
  { id: 'later', title: 'Buy later, after 2 to 3 months', icon: 'fa-clock', phase: 2,
    why: 'Buy these only if customers keep asking. They need more money or many sizes.',
    items: [
      ['putty', 'Wall Putty 20 kg', 'bag', 10, 650, 'Heavy, and gets spoiled if it gets wet'],
      ['tile-glue', 'Tile Adhesive 20 kg', 'bag', 10, 330, 'If tile workers ask'],
      ['pop-bag', 'POP 20 kg', 'bag', 15, 200, 'If your POP ghodi customers ask'],
      ['wire-coil', 'House Wire 1.5 sq mm, 90 m', 'roll', 6, 1700, 'Good brand only'],
      ['board', 'Extension Board, Heavy', 'pcs', 10, 350, 'For people renting electric machines'],
      ['elec-small', 'Switches, Sockets and Holders (mixed)', 'pcs', 150, 45, 'Many types, so start small'],
      ['led', 'LED Bulb 9 W', 'pcs', 40, 60, 'Easy sale to homes'],
      ['cpvc', 'CPVC Fittings, Mixed', 'pcs', 300, 20, 'Many sizes, so ask plumbers first'],
      ['tap', 'Water Taps (mixed)', 'pcs', 24, 180, 'If homes nearby ask'],
      ['hose', 'Water Pipe 1 inch', 'm', 60, 40, 'For site water'],
      ['grinder', 'Angle Grinder 4 inch', 'pcs', 3, 2300, 'For customers who rent one again and again'],
      ['drill', 'Drill Machine 13 mm', 'pcs', 2, 2200, 'Buy 2 only and see']
    ] }
];
// Better not to stock at all in a 15 × 40 ft shop
const AVOID = [
  ['Cement and sariya', 'very little profit, heavy, and needs a big store'],
  ['Tiles and bathroom fittings', 'needs a showroom'],
  ['Paint in all colours', 'needs a mixing machine and a lot of money'],
  ['Too many brands of one item', 'keep one cheap and one good brand']
];
const all = GROUPS.flatMap(g => g.items.map(([id, name, unit, qty, price, why]) => ({ id, name, unit, qty, price, why, group: g.id, phase: g.phase })));
const byId = new Map(all.map(i => [i.id, i]));
if (byId.size !== all.length) throw new Error('hardwareSuggestions: the same id is used twice');
module.exports = { GROUPS, AVOID, all, byId };
