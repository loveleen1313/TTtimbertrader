// The 3 address boxes of the new receipt page: house / plot no, area, gali or nearby place.
// Bills, slips and searches keep using the one line in client.address; the parts are kept next to it (client.addr).
const express = require('express');
const mongoose = require('mongoose');
const areas = require('../public/javascripts/areas');
const Client = require('./client');
const router = express.Router();
const text = v => (typeof v === 'string' ? v : '');

// The parts sent by the page, or null when they do not belong to the address line that is being saved
function read(body) {
  const t = v => areas.tidy(text(v)).slice(0, 120);
  const p = { house: t(body.addrHouse), near: t(body.addrNear), area: areas.area(t(body.addrArea)) };
  if (!p.house && !p.near && !p.area) return null;
  const untouched = text(body.addrOld) && body.addrOld === body.Address;       // old customer, boxes filled by the page
  return untouched || areas.key(areas.line(p)) === areas.key(body.Address) ? p : null;
}

// An old customer whose address only got more detail (say the area was picked): the same record is
// completed, so the customer is not in the list twice. Another house or area is a new site, as before.
async function complete(body, addr) {
  if (!addr || !text(body.addrOld) || body.addrOld === body.Address || !mongoose.isValidObjectId(text(body.addrClient))) return null;
  const c = await Client.findOne({ _id: text(body.addrClient), clientName: text(body.Name), phone: text(body.Phone), address: body.addrOld });
  if (!c) return null;
  const was = c.addr && (c.addr.house || c.addr.near || c.addr.area) ? c.addr : areas.split(c.address);
  if (!areas.samePlace(was, addr)) return null;
  await Client.updateOne({ _id: c._id }, { $set: { address: areas.line(addr), addr } });
  return Client.findById(c._id);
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

module.exports = { router, read, complete };
