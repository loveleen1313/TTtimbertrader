// The 3 address boxes of the new receipt page: house / plot no, area, gali or nearby place.
// Bills, slips and searches keep using the one line in client.address; the parts are kept next to it (client.addr).
const express = require('express');
const areas = require('../public/javascripts/areas');
const Client = require('./client');
const router = express.Router();

// The parts sent by the page, or null when the address was written in one line
function read(body) {
  const t = v => areas.tidy(typeof v === 'string' ? v : '').slice(0, 120);
  const p = { house: t(body.addrHouse), near: t(body.addrNear), area: areas.area(t(body.addrArea)) };
  return (p.house || p.near || p.area) && areas.key(areas.line(p)) === areas.key(body.Address) ? p : null;
}

// Areas typed by us that are not in the fixed list
router.get('/address-areas', async (req, res) => {
  if (!req.isAuthenticated()) return res.status(401).json([]);
  try {
    const known = new Set(areas.LIST.map(a => a.name));
    res.json((await Client.distinct('addr.area')).filter(a => a && !known.has(a)).sort());
  } catch (error) {
    console.error('Areas not loaded:', error.message);
    res.json([]);
  }
});

module.exports = { router, read };
