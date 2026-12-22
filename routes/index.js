var express = require('express');
var router = express.Router();
// Records every successful change in the Daybook (who, what, which receipt, when)
router.use(require('./currentUser').middleware);   // lets new money entries record who made them
router.use(require('./daybookLogger'));
// Labour: workers, attendance, salary, payments (all behind login)
router.use(require('./labourRoutes'));
router.use(require('./cashRoutes'));    // /cash: cash with each person at the counter
router.use(require('./stockRoutes'));   // /stock: what is in each godown and out on rent
router.use(require('./savedBillRoutes'));   // /bills: finalised GST bills kept exactly as saved
router.use(require('./enquiryRoutes'));     // /enquiries: customers who asked but did not take it (not in stock, costly…)
router.use(require('./buyListRoutes'));     // /tobuy: material to buy, noted when remembered
router.use(require('./itemNameRoutes'));    // /itemnames: other names of an item count as that item everywhere
router.use(require('./receiptCostRoutes')); // /receipt/:id/costs, /ourcosts: our own costs on a job (subcontractor…), not billed
const userModel = require('./users');
const postModel = require('./post');
const productModel = require('./product');
const passport = require('passport');
const localStrategy = require('passport-local');
passport.use(new localStrategy(userModel.authenticate()));
const upload = require('./multer');
const Client = require('./client');
const Clientsite = require('./clientsite');
const Contact = require('./contact');
const phoneModel = require('./phone');
const generalout = require('./generalout');
const scaffoldingout = require('./scaffoldingout');
const farmaout = require('./farmaout');
const farmain = require('./farmain');
const ttreceipt = require('./reciept');
const moneyinandout = require('./moneyinandout');
const Daybook = require('./daybook');
const returnitem = require('./returnitem');
const todo = require('./todo');
const transport = require('./transport');
const pooja = require('./pooja');
const deliverychallan = require('./deliverychallan')
const itembuy = require('./itembuy');
const scaffoldingin = require('./scaffoldingin');
const additionalcharge = require('./additionalcharges');
const puppeteer = require('puppeteer');
const ejs = require('ejs'); 
const Labour = require('./Labour');
const Sale = require('./Sale');
const buyitem = require('./buyitem');
 const Quotation = require("./quotation");





// GET: Render form to add new supplier

router.get('/deleteclient/:id', async (req, res) => {
  try {
    console.log(req.params.id);
    await Sale.findByIdAndDelete(req.params.id);
    res.redirect('/saleall'); // or wherever your client list page is
  } catch (err) {
    console.error('Error deleting client:', err);
    res.status(500).send('Server Error');
  }
});

router.post("/receipt/:id/toggle-pin", async (req, res) => {
  const { id } = req.params;

  try {
    const receipt = await ttreceipt.findById(id);

    if (!receipt) {
      return res.status(404).json({ error: "Receipt not found" });
    }

    receipt.pinned = !receipt.pinned;
    await receipt.save();

    res.json({ success: true, pinned: receipt.pinned });
  } catch (error) {
    console.error("Toggle Pin Error:", error);
    res.status(500).json({ error: "Server error" });
  }
});





// GET: Render form to edit an existing supplier

// Get all transport entries
router.get('/api/transports', async (req, res) => {
  try {
    const transports = await transport.find({});
    res.json(transports);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load transports' });
  }
});
// Update receipt's transportinfo
router.post('/api/update-transportinfo/:id', async (req, res) => {
  try {
    const { transportinfo } = req.body;
    await ttreceipt.findByIdAndUpdate(req.params.id, {
      transportinfo,
      // Choosing who carries it does not switch the truck on: only the truck button does,
      // so the Transport tab always matches the truck colour
      transportdate: new Date()
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update receipt transport info' });
  }
});

// POST: Update an existing supplier using product arrays


// POST: Delete a supplier






router.get('/sale', (req, res) => {
  res.render('sale');
});

router.post('/sale', async (req, res) => {
  try {
    console.log("Form Data Received:", req.body);

    let name = req.body.Name && req.body.Name.trim() !== "" ? req.body.Name : "Cash";
    const address = req.body.Address;
    const phone = req.body.Phone;
    const datetime = new Date(req.body.datetimereceipt + 'Z');

    const itemNames = ensureArray(req.body['item[]']);
    const quantities = ensureArray(req.body['quantity[]']);
    const rents = ensureArray(req.body['rent[]']);

    let finalAmount = 0;
    const items = [];

    // ✅ Process items
    for (let i = 0; i < itemNames.length; i++) {
      if (itemNames[i] && quantities[i] && rents[i]) {
        const cleanedItemName = itemNames[i].replace(/\s*\(\-?\d+\s*in\s*stock\)/i, '');
        const quantity = parseInt(quantities[i]);
        const price = parseFloat(rents[i]);

        if (isNaN(quantity) || isNaN(price)) continue;

        items.push({
          itemName: cleanedItemName,
          quantity,
          price
        });

        finalAmount += quantity * price;
      }
    }

    if (items.length === 0) {
      console.error("No valid items to save.");
      return res.status(400).send("No valid items to save.");
    }

    // ✅ Create base sale entry
    const sale = new Sale({
      name,
      address,
      phone,
      date: datetime,
      items
    });

    await sale.save();

    // ✅ Handle Additional Charges
    const additionalChargesNames = ensureArray(req.body['Additionalchargesname[]']);
    const additionalChargesAmounts = ensureArray(req.body['AdditionalchargesAmount[]']);
    const additionalCharges = [];

    for (let i = 0; i < additionalChargesNames.length; i++) {
      const chargeName = additionalChargesNames[i];
      const chargeAmount = parseFloat(additionalChargesAmounts[i]);

      if (!chargeName || isNaN(chargeAmount)) continue;

      const charge = await additionalcharge.create({
        additionalchargesName: chargeName,
        additionalchargesCost: chargeAmount,
        salett: sale._id
      });

      additionalCharges.push(charge._id);
      finalAmount += chargeAmount;
    }

    if (additionalCharges.length > 0) {
      sale.additionalcharges = additionalCharges;
      await sale.save();
    }

    // ✅ Create money-in entry (cash only)
   // ✅ Create money-in entry
if (!isNaN(finalAmount) && !isNaN(datetime.getTime())) {
  const moneyIn = await moneyinandout.create({
  inandout: '1',
  amount: finalAmount,
  Dateandtimeinandout: datetime,
  modeofpayment: req.body.modeofpayment || 'cash',
  transactionType: 'Business Sale',
  comment: 'Sale receipt ' + (req.body.serialNumber || '') + ' ' + name
});

  sale.moneyreceipt = [moneyIn._id];
  await sale.save();
}
    console.log('✅ Sale saved successfully:', sale);
    res.redirect(`/printsale/${sale.id}`);

  } catch (error) {
    console.error("❌ Error saving sale data:", error);
    res.status(500).send("Error saving sale data.");
  }
});





router.get('/printsale/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await Sale.findOne({ _id: receiptId })
    .populate('items')
    .populate('additionalcharges');
    
console.log(receiptEdit);
    if (receiptEdit) {
      res.render('printsale', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.get('/printgstsale/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await Sale.findOne({ _id: receiptId })
    .populate('items')
    .populate('additionalcharges');
    
console.log(receiptEdit);
    if (receiptEdit) {
      res.render('printgstsale', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.post("/editCHANGEadditionalcharges/:id", async (req, res) => {
  try {
      const { additionalchargesName, additionalchargesCost } = req.body;
      const updatedCharge = await additionalcharge.findByIdAndUpdate(
          req.params.id,
          { additionalchargesName, additionalchargesCost },
          { new: true }
      );

      if (!updatedCharge) {
          return res.status(404).json({ error: "Charge not found" });
      }

      res.json(updatedCharge);
  } catch (error) {
      console.error("Error updating charge:", error);
      res.status(500).json({ error: "Internal Server Error" });
  }
});

router.get("/update-client-receipts", async (req, res) => {
  try {
    // Fetch all receipts with only required fields
    const receipts = await ttreceipt.find({}, { _id: 1, "receiptclientname._id": 1 });

    // Group receipts by client ID
    const clientReceiptsMap = receipts.reduce((acc, receipt) => {
      const clientId = receipt.receiptclientname?._id;
      if (clientId) {
        acc[clientId] = acc[clientId] || [];
        acc[clientId].push(receipt._id);
      }
      return acc;
    }, {});

    // Prepare bulk update operations
    const bulkOps = Object.entries(clientReceiptsMap).map(([clientId, receiptIds]) => ({
      updateOne: {
        filter: { _id: clientId },
        update: { $set: { receiptinit: receiptIds } }
      }
    }));

    // Perform bulk update
    if (bulkOps.length > 0) {
      await Client.bulkWrite(bulkOps);
    }

    res.json({ success: true, message: "All clients updated successfully" });
  } catch (error) {
    console.error("Error updating clients:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
});

router.get('/', function(req, res, next) {
  res.redirect('/login');
});

router.get('/login', function(req, res, next) {
  // Already signed in: skip the form
  if (req.isAuthenticated && req.isAuthenticated()) return res.redirect('/ttdashboard');

  res.render('login', {
    error: req.flash('error')[0] || '',
    username: req.flash('username')[0] || '',
    signedOut: req.query.signedout === '1'
  });
});

// New logins can only be made by someone already logged in (open sign-up let bots in)
router.get('/signup', isLoggedIn, function(req, res, next) {
  const messages = { taken: 'That username or email is already used. Try another.', missing: 'Please fill in every box (password at least 8 letters).', failed: 'Could not create the login. Please try again.' };
  res.render('index', {
    title: 'Express',
    creator: req.user,
    error: messages[req.query.error] || '',
    created: String(req.query.done || '').slice(0, 40),
  });
});



router.get('/profile', isLoggedIn , async function(req, res, next){
  const  user = await userModel.findOne({username : req.session.passport.user})
  .populate("posts");
  console.log(user);
   res.render('profile', {user});
});


// Labour pages (/labouraccount, /detailemployee, /newlabour ...) are in routes/labourRoutes.js



router.post('/upload', isLoggedIn, upload.single('file'), async function(req, res){
  if (!req.file) {
    return res.status(400).send('No files were uploaded.');
  }
  
  try {
    const user = await userModel.findOne({ username: req.session.passport.user });

    const post = await postModel.create({
      image: req.file.filename,
      postText: req.body.filecaption,
      Users: user._id,
    });

    user.posts.push(post._id);
    await user.save();

    res.send('doneee');
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

  
  

router.get('/feed', isLoggedIn , function(req, res, next){
  res.render('feed');
});



router.get('/ttclient', function(req, res, next){
  res.render('clientt');
});





router.post('/ttclient', async function(req, res) {
  try {
    const clientData = await Client.create({
      clientName: req.body.clientName,
      phone: req.body.phone,
      address: req.body.address,
      Proffession: req.body.Proffession,
      comment: req.body.comment,
      worksWith: req.body.worksWith,
    });

    console.log('Client updated:', clientData);
    res.redirect('/ttclient');
  } catch (error) {
    console.error('Error updating client:', error);
    res.render('error', { error });
  }
});

router.post('/editmoney/:id', isLoggedIn, async (req, res) => {
    const { id } = req.params;

    let {
        amount,
        comment,
        modeofpayment,
        transactionType
    } = req.body;

    comment = String(comment || '').trim();

    if (comment && !comment.endsWith('(E)')) {
        comment += ' (E)';
    }

    transactionType = String(transactionType || 'Other').trim();

    try {

        console.log('Edit money request:', {
            id,
            amount,
            comment,
            modeofpayment,
            transactionType
        });

        const updatedItem = await moneyinandout.findByIdAndUpdate(
            id,
            {
                $set: {
                    amount: Number(amount),
                    comment,
                    modeofpayment,
                    transactionType
                }
            },
            {
                new: true,
                runValidators: true
            }
        );

        if (!updatedItem) {
            return res.status(404).json({
                error: 'Item not found'
            });
        }

        console.log('Updated transaction:', {
            id: updatedItem._id,
            transactionType: updatedItem.transactionType
        });

        return res.json(updatedItem);

    } catch (err) {

        console.error('Error editing money transaction:', err);

        return res.status(500).json({
            error: 'Failed to update transaction',
            details: err.message
        });
    }
});





router.get('/ttdashboard', isLoggedIn, async function(req, res, next) {
  try {
    const user = await userModel.findOne({
      username: req.session.passport.user
    });

    let daysAgo = parseInt(req.query.daysAgo) || 0;

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const startOfDay = new Date(today);
    startOfDay.setUTCDate(today.getUTCDate() - daysAgo);

    const endOfDay = new Date(startOfDay);
    endOfDay.setUTCDate(endOfDay.getUTCDate() + 1);

    // Get transactions for selected day
    const receiptEdit = await moneyinandout.find({
      Dateandtimeinandout: {
        $gte: startOfDay,
        $lt: endOfDay
      }
    }).lean();

    // Check transaction types received from MongoDB
    console.log(
      'DASHBOARD TRANSACTION TYPES:',
      receiptEdit.map(item => ({
        id: item._id,
        transactionType: item.transactionType
      }))
    );

    const alldaybook = await Daybook.find({
      Dateandtimedaybook: {
        $gte: startOfDay,
        $lt: endOfDay
      }
    });

    // Get last 7 days' payments
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setUTCDate(today.getUTCDate() - 7);

    const last7DaysPayments = await moneyinandout.find({
      Dateandtimeinandout: {
        $gte: sevenDaysAgo,
        $lt: today
      }
    });

    res.render('dashboardtt', {
      receiptEdit,
      alldaybook,
      user,
      last7DaysPayments,
      daysAgo,
      moment
    });

  } catch (err) {
    console.error('Dashboard error:', err);
    next(err);
  }
});


router.get('/receipts/count-by-phone/:phone', isLoggedIn, async (req, res) => {
  try {
    const phone = String(req.params.phone).trim();

    const clients = await Client.find({
      phone: phone
    })
    .select('receiptinit')
    .lean();

    const totalReceipts = clients.reduce(
      (total, client) => total + (client.receiptinit || []).length,
      0
    );

    res.json({
      totalReceipts,
      totalSites: clients.length
    });

  } catch (error) {
    console.error('Receipt count error:', error);
    res.status(500).json({
      error: 'Unable to calculate receipt count'
    });
  }
});


// Reads ?month=YYYY-MM (a whole calendar month; the current month runs to today) or
// ?start=YYYY-MM-DD&end=YYYY-MM-DD (end day inclusive). Defaults to the last 30 days.
// Money dates are stored as local wall-clock time marked UTC, so ranges are built as
// UTC midnights of local (India) calendar dates.
function getMoneyDateRange(query) {
  const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    moment.utc(s, 'YYYY-MM-DD', true).isValid();
  const isMonth = s => typeof s === 'string' && /^\d{4}-\d{2}$/.test(s) &&
    moment.utc(s, 'YYYY-MM', true).isValid();

  const todayStr = moment().tz('Asia/Kolkata').format('YYYY-MM-DD');
  let startDate, endDate;

  if (isMonth(query.month)) {
    const m = moment.utc(query.month, 'YYYY-MM');
    startDate = m.format('YYYY-MM-DD');
    endDate = m.clone().endOf('month').format('YYYY-MM-DD');
    if (startDate <= todayStr && endDate > todayStr) endDate = todayStr; // current month: up to today
  } else {
    endDate = isDay(query.end) ? query.end : todayStr;
    startDate = isDay(query.start)
      ? query.start
      : moment.utc(endDate).subtract(29, 'days').format('YYYY-MM-DD');
    if (startDate > endDate) [startDate, endDate] = [endDate, startDate];
  }

  // Is this a calendar month, either whole or "so far" (1st to today)?
  const start = moment.utc(startDate);
  const end = moment.utc(endDate);
  const sameMonth = start.date() === 1 && start.isSame(end, 'month');
  const periodKind = !sameMonth ? 'range'
    : end.isSame(end.clone().endOf('month'), 'day') ? 'month'
    : endDate === todayStr ? 'mtd'
    : 'range';

  return {
    todayStr,
    startDate,
    endDate,
    periodKind,
    month: periodKind === 'range' ? '' : startDate.slice(0, 7),
    rangeStart: start.toDate(),
    rangeEnd: end.clone().add(1, 'day').toDate(),
    isDefaultRange: !query.start && !query.end && !query.month
  };
}

router.get('/totalmoneydate', isLoggedIn, async function(req, res, next) {
  try {
    const { todayStr, startDate, endDate, periodKind, rangeStart, rangeEnd, isDefaultRange } = getMoneyDateRange(req.query);

    const today = moment.utc(todayStr);
    const lastMonth = today.clone().subtract(1, 'month');
    const quickRanges = [
      { label: 'This month', href: '/totalmoneydate?month=' + today.format('YYYY-MM'),
        active: periodKind !== 'range' && startDate.slice(0, 7) === today.format('YYYY-MM') },
      { label: 'Last month', href: '/totalmoneydate?month=' + lastMonth.format('YYYY-MM'),
        active: periodKind === 'month' && startDate.slice(0, 7) === lastMonth.format('YYYY-MM') },
      { label: 'Last 30 days', href: '/totalmoneydate', active: isDefaultRange }
    ];

    // Run both queries in parallel; fetch only the fields the page shows,
    // as plain objects, newest first.
    const [user, receiptEdit] = await Promise.all([
      userModel.findOne({ username: req.session.passport.user })
        .select('fullname')
        .lean(),
      moneyinandout.find({
        Dateandtimeinandout: { $gte: rangeStart, $lt: rangeEnd }
      })
        .select('inandout amount Dateandtimeinandout comment transactionType modeofpayment')
        .sort({ Dateandtimeinandout: -1, _id: -1 })
        .lean()
    ]);

    res.render('viewmoneytt', {
      receiptEdit,
      user,
      startDate,
      endDate,
      isDefaultRange,
      quickRanges
    });

  } catch (err) {
    next(err);
  }
});


// ---------------------------------------------------------------------
//  Cash flow page (/totalmoneychart) and the rows of its transaction table.
//
//  Money rules used on this page (nothing is written to the database):
//   * Entries with payment mode "pending" were recorded but not received, so they
//     are kept out of money in / out and shown on their own.
//   * Money out of type "Rent" is almost always a security deposit returned when a
//     receipt is cleared ("recipt clear TT/…"). It is cash going out, but it is not
//     spending, so money out is split into "deposits returned" and "spending".
//   * Net cash flow = money in − money out. It is not profit: it includes deposits
//     taken and returned, and leaves out rent that is still to be collected.
//   * Cash moved between people or to the bank (Cash page) is not a money entry,
//     so internal transfers never count as money in or out here.
// ---------------------------------------------------------------------
const PENDING_MODE = /^\s*pending\s*$/i;
const isPendingMode = e => PENDING_MODE.test(String(e.modeofpayment || ''));
const paymentModeNames = { cash: 'Cash', paytm: 'Paytm', upi: 'UPI', bank: 'Bank', cheque: 'Cheque', pending: 'Pending' };
const modeLabel = raw => {
  const k = String(raw || '').trim().toLowerCase();
  return !k ? 'Not set' : paymentModeNames[k] || k.charAt(0).toUpperCase() + k.slice(1);
};

// Who each entry is about: the client (through its receipt or sale bill), the worker
// paid, and the person who entered it. Looked up in bulk for the given entries.
async function moneyLinks(entries) {
  const ids = key => [...new Set(entries.map(e => e[key]).filter(Boolean).map(String))];
  const [linkedReceipts, linkedSales, linkedWorkers, linkedUsers] = await Promise.all([
    ttreceipt.find({ _id: { $in: ids('receipt') } })
      .select('receiptChallannumber receiptclientname')
      .populate('receiptclientname', 'clientName')
      .lean(),
    Sale.find({ moneyreceipt: { $in: entries.filter(e => !e.receipt).map(e => e._id) } })
      .select('name moneyreceipt')
      .lean(),
    Labour.find({ _id: { $in: ids('labour') } }).select('name').lean(),
    userModel.find({ _id: { $in: ids('by') } }).select('fullname username').lean()
  ]);
  const receiptById = new Map(linkedReceipts.map(r => [String(r._id), r]));
  const saleByMoney = new Map();
  for (const s of linkedSales) for (const m of s.moneyreceipt || []) saleByMoney.set(String(m), s);
  const workerName = new Map(linkedWorkers.map(w => [String(w._id), w.name]));
  const userName = new Map(linkedUsers.map(u => [String(u._id), String(u.fullname || u.username || '').trim() || 'Unknown']));

  // { key, label, receipt? } for one entry, or null when it is not linked to anyone
  const whoOf = e => {
    const r = e.receipt && receiptById.get(String(e.receipt));
    if (r) {
      const c = r.receiptclientname;
      return c ? { key: 'c' + c._id, label: c.clientName || 'Unnamed client', receipt: r }
               : { key: 'r' + r._id, label: 'Receipt ' + (r.receiptChallannumber || ''), receipt: r };
    }
    const s = saleByMoney.get(String(e._id));
    if (s) return { key: 's' + String(s.name || 'Cash').toLowerCase(), label: (s.name || 'Cash') + ' (sale)', sale: true };
    if (e.labour) return { key: 'w' + e.labour, label: workerName.get(String(e.labour)) || 'Removed worker', worker: true };
    return null;
  };
  const byName = e => (e.by ? userName.get(String(e.by)) || 'Unknown' : '');
  return { whoOf, byName, workerName };
}

// Resolve a promise, or give null if it takes longer than ms (the work carries on)
const settleWithin = (promise, ms) => Promise.race([
  Promise.resolve(promise).catch(err => { console.error('cash flow side figure failed:', err.message); return null; }),
  new Promise(resolve => setTimeout(() => resolve(null), ms))
]);

// Today's position: cash with people, to collect from clients, to pay back / pay
function moneyPosition(todayStr) {
  const IC = require('./itemCalc');
  const cash = require('./cashRoutes');
  return Promise.all([
    settleWithin(IC.load().then(D => IC.summary(D, todayStr, todayStr)), 2500),
    settleWithin((async () => {
      const people = await cash.cashPeople();
      const held = await Promise.all(people.map(p => cash.holdingFor(p._id)));
      return { total: held.reduce((s, h) => s + h.expected, 0), people: people.length };
    })(), 4000),
    settleWithin(buyitem.aggregate([
      { $match: { pendingAmount: { $gt: 0 } } },
      { $group: { _id: null, amount: { $sum: '$pendingAmount' }, count: { $sum: 1 } } }
    ]), 3000)
  ]).then(([summary, cashHeld, supplierAgg]) => ({
    ready: !!summary,
    collect: summary ? summary.collectTotals : null,       // active open receipts
    stale: summary ? summary.staleTotals : null,           // open but quiet for 90+ days
    staleDays: summary ? summary.staleDays : 90,
    followUp: summary ? summary.followUp.length : 0,
    cashHeld,
    supplierDue: supplierAgg ? (supplierAgg[0] || { amount: 0, count: 0 }) : null
  }));
}

router.get('/totalmoneychart', isLoggedIn, async function(req, res, next) {
  try {
    const { todayStr, startDate, endDate, periodKind, month, rangeStart, rangeEnd } = getMoneyDateRange(req.query);
    const days = moment.utc(endDate).diff(moment.utc(startDate), 'days') + 1;

    // What to compare against:
    //  whole month       -> the whole previous month
    //  month so far      -> the previous month up to the same day (1-4 Dec vs 1-4 Nov)
    //  any other range   -> the same number of days just before it
    let prevStart, prevEnd; // prevEnd is exclusive
    if (periodKind === 'month' || periodKind === 'mtd') {
      const pm = moment.utc(startDate).subtract(1, 'month');
      prevStart = pm.toDate();
      prevEnd = periodKind === 'month'
        ? rangeStart
        : pm.clone().add(Math.min(days, pm.daysInMonth()), 'days').toDate();
    } else {
      prevStart = moment.utc(startDate).subtract(days, 'days').toDate();
      prevEnd = rangeStart;
    }

    // Twelve calendar months ending with the month of the range's last day
    const monthsEnd = moment.utc(endDate).startOf('month');
    const monthsStart = monthsEnd.clone().subtract(11, 'months');
    const notPending = { modeofpayment: { $not: PENDING_MODE } };

    const [entries, prevAgg, monthAgg, position] = await Promise.all([
      moneyinandout.find({ Dateandtimeinandout: { $gte: rangeStart, $lt: rangeEnd } })
        .select('inandout amount Dateandtimeinandout transactionType modeofpayment comment receipt labour labourKind by')
        .lean(),
      moneyinandout.aggregate([
        { $match: Object.assign({ Dateandtimeinandout: { $gte: prevStart, $lt: prevEnd } }, notPending) },
        { $group: { _id: { d: '$inandout', t: '$transactionType' }, total: { $sum: '$amount' }, count: { $sum: 1 } } }
      ]),
      moneyinandout.aggregate([
        { $match: Object.assign({ Dateandtimeinandout: { $gte: monthsStart.toDate(), $lt: monthsEnd.clone().add(1, 'month').toDate() } }, notPending) },
        { $group: {
            _id: { m: { $dateToString: { format: '%Y-%m', date: '$Dateandtimeinandout' } }, d: '$inandout', rent: { $eq: ['$transactionType', 'Rent'] } },
            total: { $sum: '$amount' }, count: { $sum: 1 } } }
      ]),
      moneyPosition(todayStr),
      Daybook.create({
        daybookinandout: 'Cash chart accessed to view total money in and out summary.',
        Dateandtimedaybook: moment.utc().toDate(),
        maker: req.user.username
      })
    ]);

    const prev = { in: 0, out: 0, count: 0, depositsBack: 0 };
    const prevByType = {};   // type -> { in, out } in the comparison period
    for (const g of prevAgg) {
      const dir = g._id.d == 1 ? 'in' : 'out';
      const amt = Number(g.total) || 0;
      prev[dir] += amt;
      prev.count += g.count;
      const t = g._id.t || 'Not set';
      if (!prevByType[t]) prevByType[t] = { in: 0, out: 0 };
      prevByType[t][dir] += amt;
      if (dir === 'out' && t === 'Rent') prev.depositsBack += amt;
    }
    prev.spend = prev.out - prev.depositsBack;

    const { whoOf, byName, workerName } = await moneyLinks(entries);

    // Bucket size follows the range length so the trend chart stays readable
    const bucket = days <= 62 ? 'day' : days <= 400 ? 'week' : 'month';
    const multiYear = startDate.slice(0, 4) !== endDate.slice(0, 4);
    const bucketStart = m => bucket === 'week' ? m.clone().startOf('isoWeek') : m.clone().startOf(bucket);
    const bucketLabel = m => bucket === 'month' ? m.format('MMM YYYY')
      : (bucket === 'week' ? 'w/c ' : '') + m.format(multiYear ? 'D MMM YY' : 'D MMM');

    // Every bucket in the range, so empty days/weeks show as zero instead of disappearing
    const trendMap = new Map();
    for (let m = bucketStart(moment.utc(startDate)); m.isBefore(rangeEnd); m.add(1, bucket)) {
      trendMap.set(m.valueOf(), { label: bucketLabel(m), key: m.format('YYYY-MM-DD'), in: 0, out: 0 });
    }

    const byType = {};
    const byMode = {};
    const byDay = new Map();            // 'YYYY-MM-DD' -> { in, out, count }
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(label => ({ label, in: 0, out: 0 }));
    const totals = { in: 0, out: 0, count: 0, countIn: 0, countOut: 0, depositsBack: 0, countDepositsBack: 0 };
    const pendingIn = { amount: 0, count: 0 };
    const typeMode = {};                // type -> mode -> { in, out }
    const modesSeen = new Set();
    const byClient = {};
    const unlinkedIn = { amount: 0, count: 0 };
    const byWorker = {};
    const byUser = {};

    const add = (map, key, dir, amount) => {
      if (!map[key]) map[key] = { label: key, in: 0, out: 0, countIn: 0, countOut: 0 };
      map[key][dir] += amount;
      map[key][dir === 'in' ? 'countIn' : 'countOut']++;
    };

    for (const e of entries) {
      const amount = Number(e.amount) || 0;
      const dir = e.inandout == 1 ? 'in' : 'out';

      // Recorded but not received: shown on its own, not counted as cash
      if (isPendingMode(e)) { pendingIn.amount += amount; pendingIn.count++; continue; }

      const m = moment.utc(e.Dateandtimeinandout);
      const type = e.transactionType || 'Not set';
      totals[dir] += amount;
      totals.count++;
      totals[dir === 'in' ? 'countIn' : 'countOut']++;
      if (dir === 'out' && type === 'Rent') { totals.depositsBack += amount; totals.countDepositsBack++; }

      const b = trendMap.get(bucketStart(m).valueOf());
      if (b) b[dir] += amount;

      const dayKey = m.format('YYYY-MM-DD');
      if (!byDay.has(dayKey)) byDay.set(dayKey, { in: 0, out: 0, count: 0 });
      const dd = byDay.get(dayKey);
      dd[dir] += amount; dd.count++;

      weekdays[m.isoWeekday() - 1][dir] += amount;

      add(byType, type, dir, amount);

      const mode = modeLabel(e.modeofpayment);
      add(byMode, mode, dir, amount);

      // Type × payment mode
      if (!typeMode[type]) typeMode[type] = {};
      if (!typeMode[type][mode]) typeMode[type][mode] = { in: 0, out: 0 };
      typeMode[type][mode][dir] += amount;
      modesSeen.add(mode);

      // Client: through the receipt, else through a sale bill (workers are counted below)
      const who = whoOf(e);
      if (who && !who.worker) {
        if (!byClient[who.key]) byClient[who.key] = { label: who.label, in: 0, out: 0, count: 0, receipts: new Map(), last: null };
        const bc = byClient[who.key];
        bc[dir] += amount; bc.count++;
        if (who.receipt) bc.receipts.set(String(who.receipt._id), who.receipt.receiptChallannumber || '');
        if (!bc.last || m.isAfter(bc.last)) bc.last = m;
      } else if (dir === 'in') {
        unlinkedIn.amount += amount; unlinkedIn.count++;
      }

      // Worker paid (labour page)
      if (e.labour) {
        const k = String(e.labour);
        if (!byWorker[k]) byWorker[k] = { label: workerName.get(k) || 'Removed worker', advance: 0, salary: 0, bonus: 0, other: 0, in: 0, count: 0 };
        const w = byWorker[k];
        if (dir === 'in') w.in += amount;   // money given back by the worker
        else w[['advance', 'salary', 'bonus'].includes(e.labourKind) ? e.labourKind : 'other'] += amount;
        w.count++;
      }

      // Who entered it
      add(byUser, byName(e) || 'Not recorded', dir, amount);
    }
    totals.spend = totals.out - totals.depositsBack;

    // Clients: who paid most first (at most 25 rows; the rest summed up)
    const clientRows = Object.values(byClient)
      .map(c => ({ label: c.label, in: c.in, out: c.out, count: c.count,
        receipts: [...c.receipts].slice(0, 4).map(([id, no]) => ({ id, no })), receiptCount: c.receipts.size,
        last: c.last ? c.last.format('D MMM YYYY') : '' }))
      .sort((a, b) => b.in - a.in || b.out - a.out);
    const topClients = clientRows.slice(0, 25);
    const otherClients = clientRows.slice(25).reduce((s, c) => ({ n: s.n + 1, in: s.in + c.in, out: s.out + c.out }), { n: 0, in: 0, out: 0 });

    const workers = Object.values(byWorker).map(w => Object.assign(w, { total: w.advance + w.salary + w.bonus + w.other }))
      .sort((a, b) => b.total - a.total);

    // Biggest categories first, "Not set" always last
    const sortCats = map => Object.values(map).sort((a, b) =>
      (a.label === 'Not set') - (b.label === 'Not set') || (b.in + b.out) - (a.in + a.out));

    // Spending by type (money out without the deposits returned)
    const spendRows = Object.values(byType)
      .filter(t => t.label !== 'Rent' && t.out > 0)
      .map(t => ({ label: t.label, amount: t.out, count: t.countOut, prev: (prevByType[t.label] || { out: 0 }).out }))
      .sort((a, b) => (a.label === 'Not set') - (b.label === 'Not set') || b.amount - a.amount);

    // Running balance: net added up bucket by bucket across the range
    const trend = [...trendMap.values()];
    let running = 0;
    for (const t of trend) { running += t.in - t.out; t.running = running; }

    // Day-level highlights
    const dayLabel = k => moment.utc(k).format('ddd, D MMM YYYY');
    let bestInDay = null, bestOutDay = null, bestNetDay = null, worstNetDay = null, busiestDay = null;
    for (const [k, d] of byDay) {
      const net = d.in - d.out;
      if (d.in > 0 && (!bestInDay || d.in > bestInDay.amount)) bestInDay = { key: k, label: dayLabel(k), amount: d.in };
      if (d.out > 0 && (!bestOutDay || d.out > bestOutDay.amount)) bestOutDay = { key: k, label: dayLabel(k), amount: d.out };
      if (!bestNetDay || net > bestNetDay.amount) bestNetDay = { key: k, label: dayLabel(k), amount: net };
      if (!worstNetDay || net < worstNetDay.amount) worstNetDay = { key: k, label: dayLabel(k), amount: net };
      if (!busiestDay || d.count > busiestDay.count) busiestDay = { key: k, label: dayLabel(k), count: d.count };
    }

    // Twelve months: money in, deposits returned, spending, net
    const monthMap = new Map();
    for (let m = monthsStart.clone(); !m.isAfter(monthsEnd); m.add(1, 'month')) {
      monthMap.set(m.format('YYYY-MM'), { key: m.format('YYYY-MM'), label: m.format('MMM YY'), in: 0, out: 0, depositsBack: 0 });
    }
    for (const g of monthAgg) {
      const row = monthMap.get(g._id.m);
      if (!row) continue;
      const amt = Number(g.total) || 0;
      if (g._id.d == 1) row.in += amt;
      else { row.out += amt; if (g._id.rent) row.depositsBack += amt; }
    }
    const months = [...monthMap.values()].map(r => Object.assign(r, { spend: r.out - r.depositsBack, net: r.in - r.out }));
    const lastMonthRow = months[months.length - 1];
    if (lastMonthRow && lastMonthRow.key === todayStr.slice(0, 7)) lastMonthRow.partial = true;

    // Quick-range links (Indian financial year runs 1 Apr - 31 Mar)
    const today = moment.utc(todayStr);
    const fyStart = moment.utc([today.month() >= 3 ? today.year() : today.year() - 1, 3, 1]);
    const lastMonth = today.clone().subtract(1, 'month');
    const presets = [
      { label: 'This month', month: today.format('YYYY-MM'), start: today.clone().startOf('month'), end: today },
      { label: 'Last month', month: lastMonth.format('YYYY-MM'), start: lastMonth.clone().startOf('month'), end: lastMonth.clone().endOf('month') },
      { label: '30 days', start: today.clone().subtract(29, 'days'), end: today },
      { label: '3 months', start: today.clone().subtract(3, 'months').add(1, 'day'), end: today },
      { label: '12 months', start: today.clone().subtract(12, 'months').add(1, 'day'), end: today },
      { label: 'This FY', start: fyStart, end: today },
      { label: 'Last FY', start: fyStart.clone().subtract(1, 'year'), end: fyStart.clone().subtract(1, 'day') }
    ].map(p => {
      const start = p.start.format('YYYY-MM-DD');
      const end = p.end.format('YYYY-MM-DD');
      return {
        label: p.label,
        href: '/totalmoneychart?' + (p.month ? 'month=' + p.month : 'start=' + start + '&end=' + end),
        active: start === startDate && end === endDate
      };
    });

    // Human label for the period and for what it's compared against
    const fmtRange = (a, b) => {
      const s = moment.utc(a), e = moment.utc(b);
      if (s.isSame(e, 'day')) return s.format('D MMM YYYY');
      if (s.isSame(e, 'month')) return s.format('D') + ' – ' + e.format('D MMM YYYY');
      return s.format('D MMM YYYY') + ' – ' + e.format('D MMM YYYY');
    };
    const prevEndIncl = moment.utc(prevEnd).subtract(1, 'day');
    const periodLabel = periodKind === 'month' ? moment.utc(startDate).format('MMMM YYYY')
      : periodKind === 'mtd' ? moment.utc(startDate).format('MMMM YYYY') + ' so far (' + fmtRange(startDate, endDate) + ')'
      : fmtRange(startDate, endDate);
    const compareLabel = periodKind === 'month' ? moment.utc(prevStart).format('MMMM YYYY')
      : periodKind === 'mtd' ? 'the same days of ' + moment.utc(prevStart).format('MMMM') + ' (' + fmtRange(prevStart, prevEndIncl) + ')'
      : fmtRange(prevStart, prevEndIncl);
    const compareShort = periodKind === 'range' ? 'vs previous' : 'vs ' + moment.utc(prevStart).format('MMM');

    res.render('viewcashchart', {
      startDate,
      endDate,
      todayStr,
      month,
      periodLabel,
      compareLabel,
      compareShort,
      days,
      bucket,
      presets,
      totals,
      prev,
      pendingIn,
      activeDays: byDay.size,
      highlights: { bestInDay, bestOutDay, bestNetDay, worstNetDay, busiestDay },
      trend,
      weekdays,
      byType: sortCats(byType),
      byMode: sortCats(byMode),
      spendRows,
      months,
      prevByType,
      typeMode,
      modeOrder: sortCats(byMode).filter(m => modesSeen.has(m.label) && (m.in || m.out)).map(m => m.label),
      topClients,
      otherClients,
      clientCount: clientRows.length,
      unlinkedIn,
      workers,
      byUser: sortCats(byUser),
      position
    });
  } catch (err) {
    console.error('Error in /totalmoneychart:', err);
    res.status(500).send("Internal Server Error");
  }
});

// Rows for the cash flow page's transaction table, for the same date range as the page.
// Compact on purpose (one array per entry); the page does search, filters, sorting
// and paging itself. Nothing is written.
router.get('/totalmoneychart/entries', isLoggedIn, async function(req, res) {
  try {
    res.locals.skipDaybook = true;
    const { startDate, endDate, rangeStart, rangeEnd } = getMoneyDateRange(req.query);
    const entries = await moneyinandout.find({ Dateandtimeinandout: { $gte: rangeStart, $lt: rangeEnd } })
      .select('inandout amount Dateandtimeinandout transactionType modeofpayment comment receipt labour labourKind by enteredAt')
      .sort({ Dateandtimeinandout: -1, _id: -1 })
      .lean();
    const { whoOf, byName } = await moneyLinks(entries);

    // Repeated text goes into lists; each row points into them by position
    const lists = { types: [], modes: [], who: [], users: [] };
    const index = { types: new Map(), modes: new Map(), who: new Map(), users: new Map() };
    const idx = (name, value) => {
      if (!value) return -1;
      if (!index[name].has(value)) { index[name].set(value, lists[name].length); lists[name].push(value); }
      return index[name].get(value);
    };

    const rows = entries.map(e => {
      const who = whoOf(e);
      const comment = String(e.comment || '');
      const type = e.transactionType || '';
      const dir = e.inandout == 1 ? 1 : 0;
      // flags: 1 edited · 2 pending (not received) · 4 deposit returned · 8 worker payment · 16 sale bill
      const flags = (/\(E\)\s*$/.test(comment) ? 1 : 0) | (isPendingMode(e) ? 2 : 0)
        | (dir === 0 && type === 'Rent' && !isPendingMode(e) ? 4 : 0) | (who && who.worker ? 8 : 0) | (who && who.sale ? 16 : 0);
      return [
        String(e._id),
        e.Dateandtimeinandout ? new Date(e.Dateandtimeinandout).getTime() : 0,
        dir,
        Number(e.amount) || 0,
        idx('types', type),
        idx('modes', String(e.modeofpayment || '').trim().toLowerCase()),
        idx('who', who ? who.label : ''),
        idx('users', byName(e)),
        comment,
        who && who.receipt ? String(who.receipt._id) : '',
        who && who.receipt ? String(who.receipt.receiptChallannumber || '') : '',
        flags,
        e.enteredAt ? new Date(e.enteredAt).getTime() : 0,
        e.labourKind || ''
      ];
    });

    res.set('Cache-Control', 'no-store');
    res.json(Object.assign({ start: startDate, end: endDate, rows }, lists));
  } catch (err) {
    console.error('Error in /totalmoneychart/entries:', err);
    res.status(500).json({ error: 'Could not load the entries. Please try again.' });
  }
});



// ---------------------------------------------------------------------
//  Item summary: rent earned per item, item movement, what is on rent now,
//  rent still to come, what is due back, and money to collect on open receipts.
//  Worked out from every receipt each time (see routes/itemCalc.js).
// ---------------------------------------------------------------------
require('./itemCalc').warm(8000);   // read all receipts once shortly after start-up
router.get('/itemsummary', isLoggedIn, async function(req, res, next) {
  try {
    const IC = require('./itemCalc');
    const { todayStr, startDate, endDate, periodKind, month } = getMoneyDateRange(req.query);
    const D = await IC.load();
    const s = IC.summary(D, startDate, endDate);
    const h = IC.history(D);
    const recv = IC.rentReceivedByMonth(D, h.months);

    const today = moment.utc(todayStr);
    const lastMonth = today.clone().subtract(1, 'month');
    const fyStart = moment.utc([today.month() >= 3 ? today.year() : today.year() - 1, 3, 1]);
    const presets = [
      { label: 'This month', q: 'month=' + today.format('YYYY-MM'), s: today.clone().startOf('month'), e: today },
      { label: 'Last month', q: 'month=' + lastMonth.format('YYYY-MM'), s: lastMonth.clone().startOf('month'), e: lastMonth.clone().endOf('month') },
      { label: '3 months', s: today.clone().subtract(3, 'months').add(1, 'day'), e: today },
      { label: 'This FY', s: fyStart, e: today },
      { label: 'Last FY', s: fyStart.clone().subtract(1, 'year'), e: fyStart.clone().subtract(1, 'day') },
      { label: 'All time', s: moment.utc((h.months[0] || today.format('YYYY-MM')) + '-01'), e: today },
    ].map(p => {
      const a = p.s.format('YYYY-MM-DD'), b = p.e.format('YYYY-MM-DD');
      return { label: p.label, href: '/itemsummary?' + (p.q || ('start=' + a + '&end=' + b)), active: a === startDate && b === endDate };
    });
    const fmt = (a, b) => {
      const x = moment.utc(a), y = moment.utc(b);
      if (x.isSame(y, 'month') && x.date() === 1) return x.format('MMMM YYYY') + (y.isSame(y.clone().endOf('month'), 'day') ? '' : ' (to ' + y.format('D MMM') + ')');
      return x.format('D MMM YYYY') + ' – ' + y.format('D MMM YYYY');
    };

    res.render('itemsummary', {
      startDate, endDate, month, periodKind, todayStr,
      periodLabel: fmt(startDate, endDate),
      presets, s, h, recv,
      builtAt: moment(D.builtAt).tz('Asia/Kolkata').format('h:mm a')
    });
  } catch (err) {
    console.error('Error in /itemsummary:', err);
    next(err);
  }
});

router.get('/ttproduct', isLoggedIn , function(req, res, next){
  res.render('product');
});


// A logged-in person adds a login for someone else; they stay logged in as themselves
router.post('/register', isLoggedIn, async function(req, res){
  const username = String(req.body.username || '').trim().slice(0, 40);
  const email = String(req.body.email || '').trim().toLowerCase().slice(0, 100);
  const fullname = String(req.body.fullname || '').trim().slice(0, 100);
  const password = String(req.body.password || '');
  if (username.length < 3 || !email.includes('@') || !fullname || password.length < 8) {
    res.locals.skipDaybook = true;
    return res.redirect('/signup?error=missing');
  }
  try {
    const exact = v => new RegExp('^' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
    const clash = await userModel.findOne({ $or: [{ username: exact(username) }, { email: exact(email) }] }).select('_id').lean();
    if (clash) { res.locals.skipDaybook = true; return res.redirect('/signup?error=taken'); }
    await userModel.register(new userModel({ username, email, fullname }), password);
    res.redirect('/signup?done=' + encodeURIComponent(username));
  } catch (e) {
    console.error('register', e.message);
    res.locals.skipDaybook = true;
    res.redirect('/signup?error=' + (/exist|duplicate/i.test(e.message) ? 'taken' : 'failed'));
  }
});

router.post('/login', (req, res, next) => {
  passport.authenticate('local', async (err, user, info) => {
    if (err) {
      return next(err);
    }
    if (!user) {
      req.flash('error', 'That username and password don’t match. Please try again.');
      req.flash('username', String(req.body.username || '').slice(0, 100));
      return res.redirect('/login');
    }
    req.logIn(user, async (err) => {
      if (err) {
        return next(err);
      }
      const moment = require('moment-timezone');

      try {
        // Get current time in India (IST)
        const datetimeIST = moment.tz('Asia/Kolkata').format();
      
        // Convert to UTC format
        const datetimeUTC = moment(datetimeIST).utc().format();
      
        const daybookEntry = await Daybook.create({
          daybookinandout: 'Account login ' + user.fullname,
          Dateandtimedaybook: datetimeUTC,
          maker: user.username,
        });
      
        console.log('Daybook entry created:', daybookEntry);
      } catch (error) {
        console.error('Error creating daybook entry:', error);
      }
      
      // What's waiting for them, shown on the welcome screen (never blocks sign-in)
      let taskSummary = { open: 0, overdue: 0, fresh: 0 };
      try {
        const startOfToday = moment.tz('Asia/Kolkata').startOf('day').toDate();
        await wakeWaitingTasks();
        const open = await todo.find({ assignedTo: user._id, work: { $in: [1, 2] } })
          .select('assignedBy dueDate seenAt work').lean();
        taskSummary = {
          open: open.length,
          overdue: open.filter(t => t.dueDate && t.dueDate < startOfToday).length,
          fresh: open.filter(t => t.assignedBy && String(t.assignedBy) !== String(user._id) && !t.seenAt).length   // not opened yet
        };
      } catch (error) {
        console.error('Welcome task summary failed:', error.message);
      }

      return res.render('welcome', {
        name: user.fullname || user.username || 'there',
        taskSummary,
        redirectTo: '/ttdashboard'
      });
    });
  })(req, res, next);
});



router.get('/logout', function(req, res, next) {
  req.logout(function(err) {
    if (err) {
      return next(err);
    }
    res.redirect('/login?signedout=1');
  });
});



function isLoggedIn(req, res, next){
       if(req.isAuthenticated()) return next();
       res.redirect('/login');
};


 router.post('/ttproduct' , async function(req, res){
  try {
     const product = await productModel.create({
        itemName: req.body.itemName,
        rentPrice: req.body.rentprice,
        sellingPrice: req.body.sellingprice,
        totalQuantity:req.body.totalquantity,
        alertQuantity: req.body.alertquantity,
        buyingPrice: req.body.buyinggprice,
        workingQuantity: req.body.Workingquantity,
        comment: req.body.Comment,
        itemCategory : req.body.itemCategory,
        supplier: req.body.supplier,
        useIn : req.body.usein,
});

     
     res.redirect('/ttproduct');
  } catch (error) {
     // Handle error, e.g., send an error response
     res.status(500).send('Internal Server Error');
  }
});
  
router.get('/ttproductall', isLoggedIn , async function (req, res) {
  let allproducts = await productModel.find();
  res.render( 'productall', {allproducts} );
 
});

// Everything the receipts list page (receiptall.ejs) shows, and nothing more:
// plain objects, only the fields the page reads, phone calls only for their count,
// and returns for both general and farma items (needed for "rent so far").
function populateReceiptList(query) {
  const lean = { lean: true };
  return query
    .populate({ path: 'receiptclientname', select: 'clientName address phone', options: lean })
    .populate({ path: 'receiptclientsitename', select: 'clientNamesite phonesite addresssite', options: lean })
    .populate({
      path: 'scaffoldingitemreceipt',
      options: lean,
      populate: { path: 'returnscaffolding', model: 'scaffoldingin', select: 'Dateandtimescaffoldingreturn', options: lean }
    })
    .populate({
      path: 'generalitemreceipt',
      options: lean,
      populate: { path: 'onngoing', model: 'returnitem', select: 'quantity returndateAt mtTick', options: lean }
    })
    .populate({
      path: 'farmaitemreceipt',
      options: lean,
      populate: { path: 'onngoing', model: 'farmain', select: 'noofsetsfarma returndateAt mtTick', options: lean }
    })
    .populate({ path: 'moneyreceipt', select: 'inandout amount', options: lean })
    .populate({ path: 'additionalcharges', select: 'additionalchargesName additionalchargesCost', options: lean })
    .populate({ path: 'phone', select: '_id', options: lean })
    .lean();
}

// Load receipts by id in one query, keeping the order of the ids
async function loadReceiptsInOrder(ids) {
  const docs = await populateReceiptList(ttreceipt.find({ _id: { $in: ids } }));
  const byId = new Map(docs.map(d => [String(d._id), d]));
  return ids.map(id => byId.get(String(id))).filter(Boolean);
}

router.get('/lastallaccount/:username', isLoggedIn, async function (req, res) {
  try {
    // Find the client by ID (username param is actually an ID here)
    const client = await Client.findById(req.params.username);
    
    if (!client) {
      return res.status(404).send('Client not found');
    }

    // Collect all receipt IDs from the client schema
    const receiptIds = client.receiptinit;

    if (!receiptIds || receiptIds.length === 0) {
      return res.render('receiptall', { allproducts: [], totalNonFiltered: 0 });
    }

    // ✅ Add daybook entry here
    await Daybook.create({
      daybookinandout: `All past receipts accessed for client ${client.clientName}, showing ${receiptIds.length} total entries.`,
      Dateandtimedaybook: moment.utc().toDate(),
      maker: req.user.username
    });

    // One query for all of the client's receipts (was one query per receipt)
    const allproducts = await loadReceiptsInOrder(receiptIds);

    res.render('receiptall', {
      allproducts,
      totalNonFiltered: allproducts.length,
      pageContext: { kind: 'client', title: client.clientName || 'Client', subtitle: 'All receipts for this client' }
    });

  } catch (error) {
    console.error('Error fetching ttreceipt data:', error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/lastallaccountphone/:phone', isLoggedIn, async function (req, res) {
  try {
    const phone = String(req.params.phone || '').trim();

    if (!phone) {
      return res.status(400).send('Phone number is required');
    }

    // Find all client records having the same phone number
    const clients = await Client.find({
      phone: phone
    }).select('clientName address phone receiptinit');

    if (!clients || clients.length === 0) {
      return res.status(404).send('No clients found for this phone number');
    }

    // Collect receipt IDs from all matching clients.
    // Keep the associated client/site details.
    const receiptMap = new Map();

    clients.forEach(client => {
      (client.receiptinit || []).forEach(receiptId => {

        const id = String(receiptId);

        // Avoid displaying the same receipt twice
        if (!receiptMap.has(id)) {
          receiptMap.set(id, {
            receiptId: receiptId,
            clientName: client.clientName,
            address: client.address
          });
        }
      });
    });

    const receiptRecords = Array.from(receiptMap.values());

    if (receiptRecords.length === 0) {
      return res.render('receiptall', {
        allproducts: [],
        totalNonFiltered: 0
      });
    }

    // Record dashboard activity
    await Daybook.create({
      daybookinandout:
        `All past receipts accessed for phone ${phone}, ` +
        `covering ${clients.length} client/site records and ` +
        `${receiptRecords.length} total receipts.`,

      Dateandtimedaybook: moment.utc().toDate(),
      maker: req.user.username
    });

    // One query for every receipt across all sites (was one query per receipt)
    const loaded = await loadReceiptsInOrder(receiptRecords.map(r => r.receiptId));
    const recordById = new Map(receiptRecords.map(r => [String(r.receiptId), r]));
    const allproducts = loaded.map(receipt => {
      const record = recordById.get(String(receipt._id)) || {};
      // Attach the Client document from which this receipt was collected
      receipt.sourceClientName = record.clientName;
      receipt.sourceClientAddress = record.address;
      return receipt;
    });

    res.render('receiptall', {
      allproducts,
      totalNonFiltered: allproducts.length,
      phone,
      allSites: true,
      pageContext: { kind: 'phone', title: 'Phone ' + phone, subtitle: 'Receipts across ' + clients.length + ' client/site record' + (clients.length === 1 ? '' : 's') }
    });

  } catch (error) {
    console.error('Error fetching receipts by phone:', error);
    res.status(500).send('Internal Server Error');
  }
});


const mongoose = require('mongoose');


router.get('/api/ttreceiptfasterall', isLoggedIn, async function (req, res) {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;
    const search = req.query.search || '';

    let query = { final: { $ne: 1 }, dropbox: { $ne: 'on' } };

    if (search) {
      query.receiptChallannumber = { $regex: search, $options: 'i' };
    }

    let allproducts = await ttreceipt.find(query)
      .skip(skip)
      .limit(limit)
      .populate('receiptclientname')
      .populate('receiptclientsitename')
      .populate('scaffoldingitemreceipt')
      .populate({
        path: 'generalitemreceipt',
        populate: {
          path: 'onngoing',
          model: 'returnitem',
        }
      })
      .populate('moneyreceipt')
      .populate('additionalcharges')
      .populate('farmaitemreceipt');

    res.json({ data: allproducts });
  } catch (error) {
    console.error('Error fetching ttreceipt data:', error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/phone-history/:id', async (req, res) => {
  try {
    console.log("Phone history request for ID:", req.params.id);

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid receipt ID' });
    }

    const receiptObjectId = new mongoose.Types.ObjectId(req.params.id);

    const calls = await phoneModel.find({ receipt: receiptObjectId }).sort({ date: -1 });

    console.log("Found calls:", calls);
    res.json({ calls });
  } catch (err) {
    console.error('❌ Error fetching phone history:', err.message);
    res.status(500).json({ error: 'Failed to fetch phone history' });
  }
});
router.delete('/delete-phone-call/:id', async (req, res) => {
  try {
    const callId = req.params.id;

    // Find and delete the phone call entry
    const deleted = await phoneModel.findByIdAndDelete(callId);

    if (!deleted) {
      return res.status(404).json({ error: 'Call not found' });
    }

    // Also remove the call reference from the corresponding receipt
    await ttreceipt.updateOne(
      { phone: callId },
      { $pull: { phone: callId } }
    );

    res.status(200).json({ success: true });
  } catch (err) {
    console.error('❌ Error deleting phone call:', err);
    res.status(500).json({ error: 'Failed to delete call' });
  }
});



router.post('/savePhoneCall/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;
    const { phonetalk, date } = req.body;

    const phoneEntry = await phoneModel.create({
      phonetalk,
      date,
      receipt: receiptId, // ✅ Now correct for non-array schema
    });

    await ttreceipt.findByIdAndUpdate(receiptId, {
      $push: { phone: phoneEntry._id },
    });

    res.status(200).json({ success: true });
  } catch (err) {
    console.error('❌ Error saving phone call:', err);
    res.status(500).json({ error: 'Error saving phone call' });
  }
});



router.post('/toggleMaterialReceived/:id', isLoggedIn, async (req, res) => {
    try {
        const receipt = await ttreceipt.findById(req.params.id);

        if (!receipt) {
            return res.status(404).json({ success: false });
        }

        receipt.materialReceived = !receipt.materialReceived;

        await receipt.save();

        res.json({
            success: true,
            materialReceived: receipt.materialReceived
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false });
    }
});



// ---------------------------------------------------------------------
//  Receipt lists: Open / Flag / Transport / Dropbox / To sort / Sorted
//  are all tabs of the one All receipts page (receiptall.ejs). Each tab is
//  filtered in the database, and the counts on every tab come from the
//  same filters, so a tab's number always matches the rows it shows.
//  (These used to be separate copies of the page that loaded every receipt
//  ever made and filtered them in the template.)  Cleared receipts keep their
//  own paged page (/ttreceiptclearall) because there are thousands of them.
// ---------------------------------------------------------------------
const OPEN_RECEIPT = { final: { $ne: 1 }, dropbox: { $ne: 'on' } };
const RECEIPT_TABS = {
  open:      { filter: OPEN_RECEIPT,                         title: 'Open receipts',      subtitle: 'Every receipt that is not cleared or in Dropbox' },
  flag:      { filter: { ...OPEN_RECEIPT, flag: 'on' },      title: 'Flagged receipts',   subtitle: 'Open receipts with the flag on' },
  // Same rule as the truck icon: listed only while the truck shows red or green
  transport: { filter: { ...OPEN_RECEIPT, transport: 'on', transportColor: { $in: ['red', 'green'] } }, title: 'Transport receipts', subtitle: 'Open receipts with the truck on (red or green)' },
  dropbox:   { filter: { final: { $ne: 1 }, dropbox: 'on' }, title: 'Dropbox',            subtitle: 'Receipts parked in Dropbox' },
  tosort:    { filter: { ...OPEN_RECEIPT, sort: { $ne: 1 } }, title: 'To sort',           subtitle: 'Open receipts not marked as sorted yet' },
  sorted:    { filter: { ...OPEN_RECEIPT, sort: 1 },         title: 'Sorted',             subtitle: 'Open receipts already marked as sorted' },
};

function receiptTab(kind) {
  return async function (req, res) {
    try {
      const tab = RECEIPT_TABS[kind];
      const kinds = Object.keys(RECEIPT_TABS);
      // The list and every tab's count load at the same time
      const [allproducts, clear, ...counts] = await Promise.all([
        populateReceiptList(ttreceipt.find(tab.filter).sort({ pinned: -1, _id: -1 })),
        ttreceipt.countDocuments({ final: 1 }),
        ...kinds.map(k => ttreceipt.countDocuments(RECEIPT_TABS[k].filter))
      ]);
      const navCounts = { clear };
      kinds.forEach((k, i) => { navCounts[k] = counts[i]; });
      navCounts.all = navCounts.open;

      res.render('receiptall', {
        allproducts,
        totalNonFiltered: clear,
        navCounts,
        pageContext: { kind, title: tab.title, subtitle: tab.subtitle }
      });
    } catch (error) {
      console.error('receipt list', kind, error);
      res.status(500).send('Internal Server Error');
    }
  };
}

router.get('/ttreceiptall', isLoggedIn, receiptTab('open'));
router.get('/ttreceiptflagall', isLoggedIn, receiptTab('flag'));
router.get('/ttreceipttransportall', isLoggedIn, receiptTab('transport'));
router.get('/ttreceiptdropboxall', isLoggedIn, receiptTab('dropbox'));
router.get('/ttsortall', isLoggedIn, receiptTab('tosort'));
router.get('/ttunsortall', isLoggedIn, receiptTab('sorted'));








router.get('/ttreceiptmonthall', isLoggedIn, async function (req, res) {
  try {
    const month = parseInt(req.query.month);
    const year = parseInt(req.query.year);

    const currentDate = new Date();
    const currentMonth = isNaN(month) ? currentDate.getMonth() : month;
    const currentYear = isNaN(year) ? currentDate.getFullYear() : year;

    const startDate = new Date(currentYear, currentMonth, 1);
    const endDate = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59); // End of month

    const allproducts = await populateReceiptList(ttreceipt.find({
      receiptdate: { $gte: startDate, $lte: endDate }
    }).sort({ receiptdate: -1 }));

    res.render('receiptall', {
      allproducts,
      totalNonFiltered: 0,
      currentMonth,
      currentYear,
      pageContext: {
        kind: 'month',
        title: startDate.toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
        subtitle: 'Receipts created this month'
      }
    });

  } catch (error) {
    console.error('Error fetching ttreceipt data:', error);
    res.status(500).send('Internal Server Error');
  }
});





// /ttsortall and /ttunsortall are tabs of the receipt list (see receiptTab above)


router.get('/ttreceiptclearall', isLoggedIn, async function (req, res) {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 100;
    const skip = (page - 1) * limit;
    const search = req.query.search || '';

    // Build a filter
    const filter = { final: 1 };

    if (search.trim()) {
      // Lookup by populated field using regex – need aggregation or manual filtering later
      const regex = new RegExp(search, 'i');
      // Get all matching IDs first from populated collections
      const matchedClients = await Client.find({ name: regex }).select('_id');
      const matchedSites = await Clientsite.find({ sitename: regex }).select('_id');

      // Add OR conditions for matching
      filter.$or = [
        { receiptclientname: { $in: matchedClients } },
        { receiptclientsitename: { $in: matchedSites } },
        { receiptno: regex }, // assuming you have receiptno or other fields
      ];
    }

    const filteredCount = await ttreceipt.countDocuments(filter);

    const allproducts = await ttreceipt.find(filter)
      .populate('receiptclientname')
      .populate('receiptclientsitename')
      .populate('scaffoldingitemreceipt')
      .populate('generalitemreceipt')
      .populate('moneyreceipt')
      .populate('additionalcharges')
      .populate('farmaitemreceipt')
      .skip(skip)
      .limit(limit)
      .sort({ receiptdate: -1 }) // Sorting by receiptdate in descending order
      .lean();

    const totalPages = Math.ceil(filteredCount / limit);

    res.render('clearreceiptall', {
      allproducts,
      totalNonFiltered: 0,
      currentPage: page,
      totalPages,
      search
    });

  } catch (error) {
    console.error('Error fetching ttreceipt data:', error);
    res.status(500).send('Internal Server Error');
  }
});




// /ttreceiptflagall, /ttreceiptdropboxall and /ttreceipttransportall are tabs of the
// receipt list (see receiptTab above)

router.get('/clientall', isLoggedIn , async function(req, res) {
  try {
    const allclients = await Client.find({});
    res.render('clientall', { allclients });
  } catch (error) {
    console.error('Error fetching clients:', error);
    res.render('error', { error });
  }
});

router.get('/saleall', isLoggedIn, async function (req, res) {
  try {
    const saleRecords = await Sale.find({})
      .populate('moneyreceipt')
      .populate('additionalcharges');

    await Daybook.create({
      daybookinandout: `All sale records accessed from database. Total entries: ${saleRecords.length}`,
      Dateandtimedaybook: moment.utc().toDate(),
      maker: req.user.username
    });

    res.render('saleall', { Sale: saleRecords });
  } catch (error) {
    console.error('Error fetching sales:', error);
    res.render('error', { error });
  }
});



 



// ======================================================================
//  Tasks (to-do)
//  One person gives a task to another person, to themselves, or to everyone.
//  Who sees it: giver + that person / only me / everybody.
//  The giver can edit or delete it; the people on it can move it along,
//  tick steps, add notes, or park it as Waiting until a date.
// ======================================================================
const taskTz = require('moment-timezone');
const TASK_STATUS = { 1: 'To do', 2: 'In progress', 3: 'Done', 4: 'Waiting' };
const taskIdOf = v => (v && v._id ? String(v._id) : v ? String(v) : '');
const isObjectId = v => /^[a-f\d]{24}$/i.test(String(v || ''));
const wantsJson = req => (req.get('accept') || '').includes('application/json');
const taskBack = req => {
  const b = String((req.body && req.body.back) || '');
  return /^\/todo(\?[\w=&%.-]*)?$/.test(b) || /^\/changetodoitem\/[a-f\d]{24}$/i.test(b) ? b : '/todo';
};
const userName = u => (u && (u.fullname || u.username)) || 'Someone';

// Everyone's task: given to all, or an old task with nobody on it
const isTeamTask = t => !!t.forAll || (!t.assignedTo && !t.assignedBy);
const canSeeTask = (t, user) => isTeamTask(t) || taskIdOf(t.assignedTo) === taskIdOf(user._id) || taskIdOf(t.assignedBy) === taskIdOf(user._id);
// Edit text, reassign or delete: the person who gave it (old tasks with no giver: anyone)
const canManageTask = (t, user) => !t.assignedBy || taskIdOf(t.assignedBy) === taskIdOf(user._id);
// Move, tick steps, add notes, wait: the giver, the person doing it, or anyone for everyone's tasks
const canWorkOnTask = (t, user) => canManageTask(t, user) || isTeamTask(t) || taskIdOf(t.assignedTo) === taskIdOf(user._id);
// Database filter for "tasks this person may see"
const visibleTasksFor = user => ({
  $or: [
    { assignedTo: user._id },
    { assignedBy: user._id },
    { forAll: true },
    { assignedTo: null, assignedBy: null }
  ]
});

const asList = v => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
const parseDay = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? taskTz.tz(v, 'Asia/Kolkata').startOf('day').toDate() : null);
const niceDay = d => taskTz(d).tz('Asia/Kolkata').format('D MMM');
const addHistory = (task, user, text) => { task.history.push({ by: user && user._id, text, at: new Date() }); };

// Waiting tasks whose date has come go back to To do. Cheap; runs at most once a minute.
let lastWake = 0;
async function wakeWaitingTasks() {
  if (Date.now() - lastWake < 60 * 1000) return;
  lastWake = Date.now();
  try {
    await todo.updateMany(
      { work: 4, waitUntil: { $lte: new Date() } },
      {
        $set: { work: 1, backFromWait: true },
        $unset: { waitUntil: 1 },
        $push: { history: { text: 'Wait is over: back to To do', at: new Date() } }
      }
    );
  } catch (e) {
    console.error('Waking waiting tasks failed:', e.message);
  }
}

// Who it is for: one person, everyone ("all"), or me when nobody was picked
async function pickAssignee(req) {
  if (req.body.assignedTo === 'all') return { assignedTo: null, forAll: true };
  if (isObjectId(req.body.assignedTo)) {
    const u = await userModel.findById(req.body.assignedTo).select('_id').lean();
    if (u) return { assignedTo: u._id, forAll: false };
  }
  return { assignedTo: req.user._id, forAll: false };
}

// Steps from the form: parallel subId[] / subText[] lists. Keeps ticks on steps that already existed.
function stepsFromForm(body, existing = []) {
  const ids = asList(body.subId), texts = asList(body.subText);
  const old = new Map(existing.map(s => [String(s._id), s]));
  const steps = [];
  texts.forEach((t, i) => {
    const text = String(t || '').trim().slice(0, 300);
    if (!text || steps.length >= 50) return;
    const prev = old.get(String(ids[i] || ''));
    steps.push(prev ? { _id: prev._id, text, done: prev.done, doneBy: prev.doneBy, doneAt: prev.doneAt } : { text });
  });
  return steps;
}

const TaskParse = require('../public/javascripts/taskparse.js');
const TASK_REPEATS = ['daily', 'weekdays', 'weekly', 'monthly'];
const todayYMD = () => taskTz.tz('Asia/Kolkata').format('YYYY-MM-DD');
const ymdIST = d => taskTz(d).tz('Asia/Kolkata').format('YYYY-MM-DD');
// "Bank, #home  client" -> ['bank', 'home', 'client']
const cleanTags = v => [...new Set(asList(v).join(' ').split(/[\s,]+/)
  .map(t => t.replace(/^#/, '').toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 30))
  .filter(Boolean))].slice(0, 10);

function taskFieldsFromForm(body) {
  const priority = ['low', 'normal', 'high'].includes(body.priority) ? body.priority : 'normal';
  return {
    name: String(body.title || body.todoactual || '').trim().slice(0, 200),
    details: String(body.details || '').trim().slice(0, 2000),
    priority,
    dueDate: parseDay(body.dueDate),
    tags: cleanTags(body.tags),
    repeat: TASK_REPEATS.includes(body.repeat) ? body.repeat : ''
  };
}

// Change status and note it in the history. 4 (Waiting) is only set through the wait route.
// Returns true when the status really changed.
function setStatus(task, status, user) {
  const s = Number(status);
  const from = Number(task.work) || 1;
  if (![1, 2, 3].includes(s) || s === from) return false;
  task.work = s;
  task.completedAt = s === 3 ? new Date() : undefined;
  task.backFromWait = false;
  if (from === 4) { task.waitUntil = undefined; }
  const words = { 1: from === 3 ? 'Reopened' : from === 4 ? 'Stopped waiting' : 'Moved back to To do', 2: 'Started', 3: 'Marked done' };
  addHistory(task, user, words[s]);
  return true;
}

// A repeating task that was just marked done makes its next copy: same title, people, tags and
// steps (unticked), due on the next date. The finished one stops repeating so it can't spawn twice.
function nextRepeatCopy(task, user) {
  if (!TASK_REPEATS.includes(task.repeat) || Number(task.work) !== 3) return null;
  const today = todayYMD();
  const due = parseDay(TaskParse.nextDue(task.repeat, task.dueDate ? ymdIST(task.dueDate) : today, today));
  const copy = new todo({
    name: task.name,
    details: task.details,
    priority: task.priority,
    assignedBy: task.assignedBy,
    assignedTo: task.assignedTo,
    forAll: task.forAll,
    tags: task.tags,
    repeat: task.repeat,
    pinnedBy: task.pinnedBy,
    dueDate: due,
    work: 1,
    seenAt: task.seenAt ? new Date() : undefined,   // the person already knows this repeating task
    subtasks: (task.subtasks || []).map(s => ({ text: s.text }))
  });
  addHistory(copy, user, TaskParse.REPEAT_LABELS[task.repeat] + ': next one after ' + (task.dueDate ? niceDay(task.dueDate) : 'today'));
  task.repeat = '';
  addHistory(task, user, 'Next one made for ' + niceDay(due));
  return copy;
}

// Set the status, and if that finished a repeating task, save its next copy too
async function moveAndRepeat(task, status, user) {
  const changed = setStatus(task, status, user);
  const next = changed ? nextRepeatCopy(task, user) : null;
  await task.save();
  if (next) await next.save();
  return next;
}

async function loadTask(req, res) {
  if (!isObjectId(req.params.id)) { res.status(404).send('Task not found'); return null; }
  const task = await todo.findById(req.params.id);
  // Not on this task and not everyone's: behave as if it isn't there
  if (!task || !canSeeTask(task, req.user)) {
    res.locals.skipDaybook = true;
    if (wantsJson(req)) res.status(404).json({ error: 'Task not found' }); else res.status(404).send('Task not found');
    return null;
  }
  return task;
}

function denyTask(req, res, message) {
  res.locals.skipDaybook = true;   // nothing changed, so nothing for the daybook
  if (wantsJson(req)) return res.status(403).json({ error: message });
  req.flash('todo', message);
  return res.redirect(taskBack(req));
}

async function taskUsers() {
  return userModel.find({}, 'username fullname').sort({ fullname: 1, username: 1 }).lean();
}
const plainUser = u => ({ _id: String(u._id), username: u.username, fullname: u.fullname });
const TASK_PEOPLE = 'username fullname';

router.get('/todo', isLoggedIn, async (req, res) => {
  try {
    await wakeWaitingTasks();
    // Finished tasks older than two weeks are tucked away, so the board stays quick as months go by
    const showAllDone = req.query.done === 'all';
    const doneCutoff = taskTz.tz('Asia/Kolkata').startOf('day').subtract(14, 'days').toDate();
    const oldDone = { work: 3, $or: [{ completedAt: { $lt: doneCutoff } }, { completedAt: null, updatedAt: { $lt: doneCutoff } }] };
    const filter = showAllDone ? visibleTasksFor(req.user) : { $and: [visibleTasksFor(req.user), { $nor: [oldDone] }] };
    const [alltodo, users, hiddenDone] = await Promise.all([
      todo.find(filter)
        .populate('assignedBy', TASK_PEOPLE)
        .populate('assignedTo', TASK_PEOPLE)
        .populate('subtasks.doneBy', TASK_PEOPLE)
        .populate('notes.by', TASK_PEOPLE)
        .sort({ updatedAt: -1, _id: -1 })
        .lean(),
      taskUsers(),
      showAllDone ? 0 : todo.countDocuments({ $and: [visibleTasksFor(req.user), oldDone] })
    ]);
    // Tasks given to me that I haven't opened before: flag as new now, mark as seen for the giver
    const unseen = alltodo.filter(t => taskIdOf(t.assignedTo) === String(req.user._id) && !t.seenAt).map(t => String(t._id));
    if (unseen.length) await todo.updateMany({ _id: { $in: unseen } }, { $set: { seenAt: new Date() } }, { timestamps: false });

    // Pinned by me comes first everywhere
    const me = String(req.user._id);
    alltodo.forEach(t => { t.pinned = (t.pinnedBy || []).some(p => String(p) === me); });
    alltodo.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

    const views = ['today', 'mine', 'given', 'team'];
    res.render('todo', {
      alltodo,
      users,
      currentUser: plainUser(req.user),
      view: views.includes(req.query.view) ? req.query.view : 'mine',
      unseen,
      hiddenDone,
      showAllDone,
      repeatLabels: TaskParse.REPEAT_LABELS,
      todayIST: taskTz.tz('Asia/Kolkata').format('YYYY-MM-DD'),
      istDate: d => (d ? taskTz(d).tz('Asia/Kolkata').format('YYYY-MM-DD') : ''),
      niceDate: d => (d ? niceDay(d) : ''),
      ago: d => (d ? taskTz(d).fromNow() : ''),
      daysLeft: d => (d ? Math.max(0, taskTz(d).tz('Asia/Kolkata').startOf('day').diff(taskTz.tz('Asia/Kolkata').startOf('day'), 'days')) : 0),
      message: req.flash('todo')[0] || ''
    });
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

// For the top strip and sidebar badge on every page
router.get('/todo/summary', isLoggedIn, async (req, res) => {
  try {
    await wakeWaitingTasks();
    const me = String(req.user._id);
    const open = await todo.find({ $and: [visibleTasksFor(req.user), { work: { $in: [1, 2] } }] })
      .select('name work priority dueDate assignedBy assignedTo forAll backFromWait seenAt createdAt pinnedBy')
      .populate('assignedBy', TASK_PEOPLE)
      .lean();
    // "Pending for me": given to me (incl. my own) or to everyone
    const mine = open.filter(t => taskIdOf(t.assignedTo) === me || isTeamTask(t));
    const startOfToday = taskTz.tz('Asia/Kolkata').startOf('day').toDate();
    const pinned = t => (t.pinnedBy || []).some(p => String(p) === me);
    const rank = t => (pinned(t) ? 0 : 6) + (t.dueDate && t.dueDate < startOfToday ? 0 : 3) + (t.priority === 'high' ? 0 : 1) + (t.backFromWait ? 0 : 1);
    mine.sort((a, b) => rank(a) - rank(b) || new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const waiting = await todo.countDocuments({ $and: [visibleTasksFor(req.user), { work: 4 }] });
    res.json({
      pending: mine.length,
      fresh: mine.filter(t => taskIdOf(t.assignedTo) === me && !t.seenAt && taskIdOf(t.assignedBy) !== me).length,
      overdue: mine.filter(t => t.dueDate && t.dueDate < startOfToday).length,
      waiting,
      items: mine.slice(0, 6).map(t => ({
        id: String(t._id),
        name: t.name || 'Untitled task',
        status: t.work,
        high: t.priority === 'high',
        overdue: !!(t.dueDate && t.dueDate < startOfToday),
        due: t.dueDate ? niceDay(t.dueDate) : '',
        back: !!t.backFromWait,
        pinned: pinned(t),
        fresh: taskIdOf(t.assignedTo) === me && !t.seenAt && taskIdOf(t.assignedBy) !== me,
        view: isTeamTask(t) ? 'team' : 'mine',
        from: isTeamTask(t) ? 'Everyone' : taskIdOf(t.assignedBy) === me ? 'You' : userName(t.assignedBy)
      }))
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Could not load tasks' });
  }
});

router.get('/addtodo', isLoggedIn, async (req, res) => {
  try {
    res.render('addtodo', {
      users: await taskUsers(),
      currentUser: plainUser(req.user),
      task: null,
      presetTo: req.query.to === 'all' ? 'all' : isObjectId(req.query.to) ? String(req.query.to) : String(req.user._id),
      canManage: true
    });
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/savetodo', isLoggedIn, async (req, res) => {
  try {
    const fields = taskFieldsFromForm(req.body);
    if (!fields.name) return res.redirect('/addtodo');
    const who = await pickAssignee(req);
    const task = new todo({
      ...fields,
      dueDate: fields.dueDate || undefined,
      work: 1,
      assignedBy: req.user._id,
      ...who,
      subtasks: stepsFromForm(req.body)
    });
    const target = who.forAll ? 'everyone' : String(who.assignedTo) === String(req.user._id) ? null : userName(await userModel.findById(who.assignedTo).select(TASK_PEOPLE).lean());
    addHistory(task, req.user, target ? 'Given to ' + target : 'Own task');
    const note = String(req.body.note || '').trim().slice(0, 1000);
    if (note) task.notes.push({ by: req.user._id, text: note });
    await task.save();
    res.redirect(who.forAll ? '/todo?view=team' : target ? '/todo?view=given' : '/todo?view=mine');
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.get('/changetodoitem/:id', isLoggedIn, async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).send('Task not found');
    const task = await todo.findById(req.params.id)
      .populate('assignedBy', TASK_PEOPLE)
      .populate('assignedTo', TASK_PEOPLE)
      .populate('notes.by', TASK_PEOPLE)
      .populate('history.by', TASK_PEOPLE)
      .lean();
    if (!task || !canSeeTask(task, req.user)) return res.status(404).send('Task not found');
    if (!canWorkOnTask(task, req.user)) return denyTask(req, res, 'Only the people on this task can change it.');
    res.render('todochange', {
      users: await taskUsers(),
      currentUser: plainUser(req.user),
      task,
      presetTo: task.forAll ? 'all' : taskIdOf(task.assignedTo) || 'all',
      canManage: canManageTask(task, req.user),
      dueValue: task.dueDate ? taskTz(task.dueDate).tz('Asia/Kolkata').format('YYYY-MM-DD') : '',
      niceDate: d => (d ? taskTz(d).tz('Asia/Kolkata').format('D MMM, h:mm a') : '')
    });
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/updatetodo/:id', isLoggedIn, async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    if (!canWorkOnTask(task, req.user)) return denyTask(req, res, 'Only the people on this task can change it.');

    if (canManageTask(task, req.user)) {
      const fields = taskFieldsFromForm(req.body);
      const snap = () => JSON.stringify([task.name, task.details, task.priority, String(task.dueDate || ''), [...(task.tags || [])], task.repeat || '']);
      const before = snap();
      if (fields.name) task.name = fields.name;
      task.details = fields.details;
      task.priority = fields.priority;
      task.dueDate = fields.dueDate || undefined;
      task.tags = fields.tags;
      task.repeat = fields.repeat;
      if (before !== snap()) addHistory(task, req.user, 'Details changed');
      const who = await pickAssignee(req);
      const changed = who.forAll !== !!task.forAll || String(who.assignedTo || '') !== taskIdOf(task.assignedTo);
      if (changed) {
        task.forAll = who.forAll;
        task.assignedTo = who.assignedTo || undefined;
        task.seenAt = undefined;
        const name = who.forAll ? 'everyone' : String(who.assignedTo) === String(req.user._id) ? 'self' : userName(await userModel.findById(who.assignedTo).select(TASK_PEOPLE).lean());
        addHistory(task, req.user, 'Given to ' + name);
      }
      if (!task.assignedBy) task.assignedBy = req.user._id;
    }
    // Both people can change the steps and the status
    task.subtasks = stepsFromForm(req.body, task.subtasks);
    const next = await moveAndRepeat(task, req.body.status || req.body.toggle, req.user);
    if (next) req.flash('todo', 'Done. The next one is due ' + niceDay(next.dueDate) + '.');
    res.redirect(taskBack(req));
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

// Move a task: to a given status (body.to = 1/2/3), or one step forward
router.post('/movetodo/:id', isLoggedIn, async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    if (!canWorkOnTask(task, req.user)) return denyTask(req, res, 'Only the people on this task can move it.');
    const current = Number(task.work) || 1;
    const next = await moveAndRepeat(task, req.body.to ? Number(req.body.to) : current === 4 ? 1 : Math.min(current + 1, 3), req.user);
    const repeatNote = next ? 'Done. The next one is due ' + niceDay(next.dueDate) + '.' : '';
    if (wantsJson(req)) return res.json({ ok: true, status: task.work, label: TASK_STATUS[task.work], next: next ? String(next._id) : null, message: repeatNote });
    if (repeatNote) req.flash('todo', repeatNote);
    res.redirect(taskBack(req));
  } catch (error) {
    console.error('Error moving task:', error);
    res.status(500).send('Unable to move task');
  }
});

// Park a task until a date, e.g. "client asked for 10 days to pay". It comes back to To do by itself.
router.post('/todo/:id/wait', isLoggedIn, async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    if (!canWorkOnTask(task, req.user)) return denyTask(req, res, 'Only the people on this task can put it on hold.');
    const days = parseInt(req.body.days, 10);
    let until = parseDay(req.body.until);
    if (!until && days > 0 && days <= 365) until = taskTz.tz('Asia/Kolkata').startOf('day').add(days, 'days').toDate();
    if (!until || until <= new Date()) {
      req.flash('todo', 'Pick how many days to wait, or a date after today.');
      res.locals.skipDaybook = true;
      return res.redirect(taskBack(req));
    }
    task.work = 4;
    task.waitUntil = until;
    task.waitReason = String(req.body.reason || '').trim().slice(0, 200);
    task.backFromWait = false;
    task.completedAt = undefined;
    addHistory(task, req.user, 'Waiting until ' + niceDay(until) + (task.waitReason ? ': ' + task.waitReason : ''));
    await task.save();
    if (wantsJson(req)) return res.json({ ok: true, until });
    res.redirect(taskBack(req));
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/deletetodoitem/:id', isLoggedIn, async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    if (!canManageTask(task, req.user)) return denyTask(req, res, 'Only the person who gave this task can delete it.');
    await task.deleteOne();
    res.redirect(taskBack(req));
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

// One line from the quick-add bar: "Pay electricity bill tomorrow !high #home @shraddha"
router.post('/todo/quick', isLoggedIn, async (req, res) => {
  try {
    const view = ['today', 'mine', 'given', 'team'].includes(req.body.view) ? req.body.view : 'mine';
    const users = await taskUsers();
    const me = String(req.user._id);
    const p = TaskParse.parse(String(req.body.text || '').slice(0, 400), { today: todayYMD(), users: users.map(plainUser), me });
    const name = p.title.slice(0, 200);
    if (!name) {
      res.locals.skipDaybook = true;
      return wantsJson(req) ? res.status(400).json({ error: 'Write what needs doing.' }) : res.redirect('/todo?view=' + view);
    }
    // No @name: everyone's tab adds for everyone, the others add for me
    const assignee = p.assignee || (view === 'team' ? 'all' : me);
    const forAll = assignee === 'all';
    const assignedTo = forAll ? null : assignee;
    // Added from Today with no date: it's for today
    const due = p.due || (view === 'today' ? todayYMD() : null);
    const task = new todo({
      name,
      priority: p.priority,
      tags: p.tags,
      repeat: p.repeat,
      dueDate: parseDay(due) || undefined,
      work: 1,
      assignedBy: req.user._id,
      assignedTo: assignedTo || undefined,
      forAll
    });
    const target = forAll ? 'everyone' : assignedTo === me ? null : userName(users.find(u => String(u._id) === assignedTo));
    addHistory(task, req.user, target ? 'Given to ' + target : 'Own task');
    await task.save();
    // The daybook is public: private tasks go in without their title
    res.locals.daybookCtx = forAll ? name + ' (for everyone)' : 'private task' + (target ? ' → ' + target : ' (own)');

    const goTo = forAll ? 'team' : target ? 'given' : view === 'today' || view === 'mine' ? view : 'mine';
    const said = [target ? 'given to ' + (forAll ? 'everyone' : target) : 'added', due ? 'due ' + niceDay(parseDay(due)) : '', p.repeat ? TaskParse.REPEAT_LABELS[p.repeat].toLowerCase() : ''].filter(Boolean).join(', ');
    if (wantsJson(req)) return res.json({ ok: true, id: String(task._id), view: goTo, message: '"' + name + '" ' + said });
    req.flash('todo', '"' + name + '" ' + said + '.');
    res.redirect('/todo?view=' + goTo + '#task-' + task._id);
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

// Pin / unpin for me only. Personal, so it doesn't touch the task's "last changed" time or the daybook.
router.post('/todo/:id/pin', isLoggedIn, async (req, res) => {
  try {
    res.locals.skipDaybook = true;
    const task = await loadTask(req, res);
    if (!task) return;
    const pinned = (task.pinnedBy || []).some(p => String(p) === String(req.user._id));
    await todo.updateOne({ _id: task._id }, pinned ? { $pull: { pinnedBy: req.user._id } } : { $addToSet: { pinnedBy: req.user._id } }, { timestamps: false });
    if (wantsJson(req)) return res.json({ ok: true, pinned: !pinned });
    res.redirect(taskBack(req));
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

// ----- Notes: messages between the giver and the doer -----
router.post('/todo/:id/note', isLoggedIn, async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    if (!canWorkOnTask(task, req.user)) return denyTask(req, res, 'Only the people on this task can add notes.');
    const text = String(req.body.text || '').trim().slice(0, 1000);
    if (!text) { res.locals.skipDaybook = true; return wantsJson(req) ? res.status(400).json({ error: 'Write something first.' }) : res.redirect(taskBack(req)); }
    if (task.notes.length >= 200) return denyTask(req, res, 'This task has too many notes.');
    task.notes.push({ by: req.user._id, text });
    await task.save();
    if (wantsJson(req)) {
      const n = task.notes[task.notes.length - 1];
      return res.json({ ok: true, note: { _id: n._id, text: n.text, by: req.user.fullname || req.user.username, at: n.at } });
    }
    res.redirect(taskBack(req));
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

// ----- Steps (subtasks) -----
router.post('/todo/:id/subtask', isLoggedIn, async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    if (!canWorkOnTask(task, req.user)) return denyTask(req, res, 'Only the people on this task can add steps.');
    const text = String(req.body.text || '').trim().slice(0, 300);
    if (text && task.subtasks.length < 50) {
      task.subtasks.push({ text });
      await task.save();
    }
    if (wantsJson(req)) {
      const s = task.subtasks[task.subtasks.length - 1];
      return res.json({ ok: !!text, subtask: s && { _id: s._id, text: s.text, done: s.done } });
    }
    res.redirect(taskBack(req));
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/todo/:id/subtask/:sid/toggle', isLoggedIn, async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    if (!canWorkOnTask(task, req.user)) return denyTask(req, res, 'Only the people on this task can tick its steps.');
    const step = isObjectId(req.params.sid) && task.subtasks.id(req.params.sid);
    if (!step) return wantsJson(req) ? res.status(404).json({ error: 'Step not found' }) : res.redirect(taskBack(req));
    step.done = !step.done;
    step.doneBy = step.done ? req.user._id : undefined;
    step.doneAt = step.done ? new Date() : undefined;
    // First step ticked on a fresh task: it's clearly under way
    if (step.done && Number(task.work) === 1) setStatus(task, 2, req.user);
    await task.save();
    if (wantsJson(req)) {
      return res.json({
        ok: true,
        done: step.done,
        doneCount: task.subtasks.filter(s => s.done).length,
        total: task.subtasks.length,
        status: task.work,
        by: step.done ? (req.user.fullname || req.user.username) : ''
      });
    }
    res.redirect(taskBack(req));
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/todo/:id/subtask/:sid/delete', isLoggedIn, async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    if (!canWorkOnTask(task, req.user)) return denyTask(req, res, 'Only the people on this task can remove its steps.');
    const step = isObjectId(req.params.sid) && task.subtasks.id(req.params.sid);
    if (step) { step.deleteOne(); await task.save(); }
    if (wantsJson(req)) return res.json({ ok: true });
    res.redirect(taskBack(req));
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


// Route to retrieve and render transport information
router.get('/transportinfo', isLoggedIn, async (req, res) => {
  try {
    // Assuming `Transport` is your Mongoose model, make sure it matches your actual model name
    const transportData = await transport.find();

    // Render the transport info page with the retrieved transport data
    res.render('transportinfo', { transport: transportData });
  } catch (error) {
    console.error("Error fetching transport information:", error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/printtransport', isLoggedIn, async (req, res) => {
  try {
    // Fetch all transport data from the database
    const transportData = await transport.find();

    // Render the print-friendly transport page
    res.render('printtransport', { transport: transportData });
  } catch (error) {
    console.error("Error fetching transport data for printing:", error);
    res.status(500).send('Internal Server Error');
  }
});



router.get('/username/:username', async (req, res) => {
  try {
    const regex = new RegExp(`^${req.params.username}`, 'i');

    let user = await Client.find({ clientName: regex });

    if (user.length === 0) {
        user = await Client.find({ phone: regex });
    }
    if (user) {
      
      res.json(user);
    } else {
      console.log("User not found");
      res.status(404).json({ error: "User not found" });
    }
  } catch (error) {
    console.error("Error fetching data:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
});


router.get('/addgeneral/:id', async (req, res) => {`1e`
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('receiptclientsitename')
    .populate('scaffoldingitemreceipt')
    .populate('generalitemreceipt')
    .populate('generalitemreceipt')
    .populate('moneyreceipt')
    .populate('farmaitemreceipt');


    if (receiptEdit) {
      res.render('addgeneral', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/addscaffolding/:id', isLoggedIn , async (req, res) => {`1e`
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('receiptclientsitename')
    .populate('scaffoldingitemreceipt')
    .populate('generalitemreceipt')
    .populate('generalitemreceipt')
    .populate('moneyreceipt')
    .populate('farmaitemreceipt');

    if (receiptEdit) {
      res.render('addscaffolding', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/addfarma/:id', async (req, res) => {`1e`
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('receiptclientsitename')
    .populate('farmaitemreceipt');

    if (receiptEdit) {
      res.render('addfarmaa', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/return/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('receiptclientsitename')
    .populate('additionalcharges')
    .populate({
      path: 'scaffoldingitemreceipt',
      populate: {
          path: 'returnscaffolding',
          model: 'scaffoldingin',  // Assuming the model name for returnitem
      }
  })

    .populate({
        path: 'generalitemreceipt',
        populate: {
            path: 'onngoing',
            model: 'returnitem',  // Assuming the model name for returnitem
        }
    })

    .populate('moneyreceipt')
    .populate('generalinreceipt')
    .populate({
      path:'farmaitemreceipt',
      populate:{
        path: 'onngoing',
        model: 'farmain',
      }
    });



    if (receiptEdit) {
      // Rent till date, advance left and how many days it still covers (same rules as the bill)
      const rentSummary = require('./receiptRent').summarise(receiptEdit);
      const godowns = (await require('./stockModels').Godown.find({}).lean()).sort((x, y) => (x.order - y.order) || (new Date(x.createdAt) - new Date(y.createdAt)));
      const ourCosts = await require('./receiptCostRoutes').costsFor(receiptEdit._id).catch(() => null);
      res.render('receiptedit', { receiptEdit, rentSummary, godowns, ourCosts, siteSaved: req.query.site === 'saved', godownSaved: req.query.godown === 'saved' });
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

// Add or change the site (contact) person of a receipt, from the return page
router.post('/receipt/:id/site', isLoggedIn, async (req, res) => {
  try {
    const receipt = await ttreceipt.findById(req.params.id).select('receiptclientname receiptclientsitename');
    if (!receipt) return res.status(404).send('Receipt not found');
    const clean = v => String(v || '').trim().slice(0, 120);
    const fields = {
      clientNamesite: clean(req.body.Namesite),
      phonesite: clean(req.body.Phonesite),
      addresssite: clean(req.body.Addresssite),
      commentsite: clean(req.body.commentsite),
    };
    if (receipt.receiptclientsitename) {
      await Clientsite.updateOne({ _id: receipt.receiptclientsitename }, { $set: fields });
    } else if (fields.clientNamesite || fields.phonesite || fields.addresssite) {
      const site = await Clientsite.create({ ...fields, client: receipt.receiptclientname });
      await ttreceipt.updateOne({ _id: receipt._id }, { $set: { receiptclientsitename: site._id } });
    }
    res.redirect('/return/' + receipt._id + '?site=saved');
  } catch (error) {
    console.error(error);
    res.status(500).send('Could not save the site person');
  }
});

// One receipt with everything the bill needs (print3 and the clear page use the same)
function loadBillReceipt(id) {
  return ttreceipt.findById(id)
    .populate('receiptclientname')
    .populate('additionalcharges')
    .populate('receiptclientsitename')
    .populate({ path: 'scaffoldingitemreceipt', populate: [{ path: 'onngoing', model: 'returnitem' }, { path: 'returnscaffolding', model: 'scaffoldingin' }] })
    .populate({ path: 'generalitemreceipt', populate: { path: 'onngoing', model: 'returnitem' } })
    .populate('moneyreceipt')
    .populate('generalinreceipt')
    .populate({ path: 'farmaitemreceipt', populate: { path: 'onngoing', model: 'farmain' } });
}

// Clear receipt (close the account). The rent shown and the amount to settle come from the
// bill itself (print3 is rendered and its item table and total are reused), so this page can
// never show a different amount from the bill the customer gets.
router.get('/seebill/:id', isLoggedIn, async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(String(req.params.id))) return res.status(404).send('Receipt not found');
    const receiptEdit = await loadBillReceipt(req.params.id);
    if (!receiptEdit) return res.status(404).send('Receipt not found');

    const billHtml = await new Promise((ok, fail) => res.render('print3', { receiptEdit }, (e, html) => (e ? fail(e) : ok(html))));
    const t0 = billHtml.indexOf('<!--bill-table-->'), t1 = billHtml.indexOf('<!--/bill-table-->');
    const table = t0 >= 0 && t1 > t0 ? billHtml.slice(t0 + 17, t1).replace(/<script[\s\S]*?<\/script>/gi, '') : '';
    const fm = billHtml.match(/<!--bill-final:(-?[\d.]+)-->/);
    const rent = fm ? Number(fm[1]) : null;

    // Security / advance held = money in minus money out on this receipt (same as the bill)
    let advance = 0;
    (receiptEdit.moneyreceipt || []).forEach(m => { if (!m) return; if (Number(m.inandout) === 1) advance += Number(m.amount) || 0; else if (Number(m.inandout) === 0) advance -= Number(m.amount) || 0; });

    // What is still with the customer
    const lines = require('./stockCalc').receiptLines(receiptEdit).filter(l => l.pending > 0);
    const generalOut = new Set((receiptEdit.generalitemreceipt || []).filter(Boolean).map(g => String(g.itemoutname || '').trim()));
    const stillOut = lines.map(l => ({ name: l.name, qty: l.pending, general: generalOut.has(l.name) }));

    const ourCosts = await require('./receiptCostRoutes').costsFor(receiptEdit._id).catch(() => null);
    res.render('seebill', { receiptEdit, table, rent, advance: Math.round(advance * 100) / 100, stillOut, ourCosts });
  } catch (error) {
    console.error(error);
    res.status(500).send('Could not open the clear page');
  }
});

router.get('/viewrender/:id', isLoggedIn , async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('additionalcharges')
    .populate('receiptclientsitename')
    .populate({
      path: 'scaffoldingitemreceipt',
      populate: {
          path: 'returnscaffolding',
          model: 'scaffoldingin',  // Assuming the model name for returnitem
      }
  })
    .populate({
        path: 'generalitemreceipt',
        populate: {
            path: 'onngoing',
            model: 'returnitem',  // Assuming the model name for returnitem
        }
    })
    .populate('moneyreceipt')
    .populate('generalinreceipt')
    .populate({
      path:'farmaitemreceipt',
      populate:{
        path: 'onngoing',
        model: 'farmain',
      }
    });

res.send(receiptEdit)

    if (receiptEdit) {
      // Rent till date, advance left and how many days it still covers (same rules as the bill)
      const rentSummary = require('./receiptRent').summarise(receiptEdit);
      const godowns = (await require('./stockModels').Godown.find({}).lean()).sort((x, y) => (x.order - y.order) || (new Date(x.createdAt) - new Date(y.createdAt)));
      const ourCosts = await require('./receiptCostRoutes').costsFor(receiptEdit._id).catch(() => null);
      res.render('receiptedit', { receiptEdit, rentSummary, godowns, ourCosts, siteSaved: req.query.site === 'saved', godownSaved: req.query.godown === 'saved' });
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.get('/printall', async (req, res) => {
  try {
    let allproducts = await ttreceipt.find()
      .populate('receiptclientname')
      .populate('receiptclientsitename')
      .populate('scaffoldingitemreceipt')
      .populate({
        path: 'generalitemreceipt',
        populate: {
            path: 'onngoing',
            model: 'returnitem', 
        }
    })
      .populate('moneyreceipt')
      .populate('additionalcharges')
      .populate('farmaitemreceipt');

    // Filter the products based on the condition
    const filteredProducts = allproducts.filter(product => product.final !== 1 && product.dropbox !== 'on');

    // Calculate total non-filtered products
    const totalNonFiltered = allproducts.length - filteredProducts.length;

    res.render('ttprintall', { allproducts: filteredProducts, totalNonFiltered });

  } catch (error) {
    console.error('Error fetching ttreceipt data:', error);
    res.status(500).send('Internal Server Error');
  }
});







router.get('/print/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('additionalcharges')
    .populate('receiptclientsitename')
    .populate({
      path: 'scaffoldingitemreceipt',
      populate: {
          path: 'onngoing',
          model: 'returnitem',  // Assuming the model name for returnitem
      }
  })
    .populate({
        path: 'generalitemreceipt',
        populate: {
            path: 'onngoing',
            model: 'returnitem',  // Assuming the model name for returnitem
        }
    })
    .populate('moneyreceipt')
    .populate('generalinreceipt')
    .populate('farmaitemreceipt');



    if (receiptEdit) {
      res.render('print', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.get('/printgst/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('additionalcharges')
    .populate('receiptclientsitename')
    .populate({
      path: 'scaffoldingitemreceipt',
      populate: {
          path: 'onngoing',
          model: 'returnitem',  // Assuming the model name for returnitem
      }
  })
    .populate({
        path: 'generalitemreceipt',
        populate: {
            path: 'onngoing',
            model: 'returnitem',  // Assuming the model name for returnitem
        }
    })
    .populate('moneyreceipt')
    .populate('generalinreceipt')
    .populate('farmaitemreceipt');



    if (receiptEdit) {
      res.render('printgst', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.get('/gstprint/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('additionalcharges')
    .populate('receiptclientsitename')
    .populate({
      path: 'scaffoldingitemreceipt',
      populate: [
        { path: 'onngoing', model: 'returnitem' },
        { path: 'returnscaffolding', model: 'scaffoldingin' }   // return date ends the rent
      ]
  })
    .populate({
        path: 'generalitemreceipt',
        populate: {
            path: 'onngoing',
            model: 'returnitem',  // Assuming the model name for returnitem
        }
    })
    .populate('moneyreceipt')
    .populate('generalinreceipt')
    .populate('farmaitemreceipt');



    if (receiptEdit) {
      // Copies of this bill already finalised (newest first), shown above the bill
      const SavedBill = require('./savedBillModel');
      const savedBills = await SavedBill.find({ receipt: receiptEdit._id, kind: 'gst' })
        .sort({ version: -1 }).limit(10).select('version createdAt savedByName billNo billSeq').lean().catch(() => []);
      // Finalised: show its GST number. Not yet: show the number it would get (given for real on finalise)
      const numbered = savedBills.find(b => b.billSeq != null);
      const gstBillNo = numbered ? numbered.billNo : await SavedBill.peekNextBillNo(new Date()).catch(() => '');
      res.render('gstprint', { receiptEdit, savedBills, gstBillNo, gstFinal: !!numbered });
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.get('/gstprint2/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('additionalcharges')
    .populate('receiptclientsitename')
    .populate({
      path: 'scaffoldingitemreceipt',
      populate: {
          path: 'onngoing',
          model: 'returnitem',  // Assuming the model name for returnitem
      }
  })
    .populate({
        path: 'generalitemreceipt',
        populate: {
            path: 'onngoing',
            model: 'returnitem',  // Assuming the model name for returnitem
        }
    })
    .populate('moneyreceipt')
    .populate('generalinreceipt')
    .populate('farmaitemreceipt');



    if (receiptEdit) {
      res.render('gstprint2', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.get('/print2/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('additionalcharges')
    .populate('receiptclientsitename')
    .populate({
      path: 'scaffoldingitemreceipt',
      populate: {
          path: 'onngoing',
          model: 'returnitem',  // Assuming the model name for returnitem
      }
  })
    .populate({
        path: 'generalitemreceipt',
        populate: {
            path: 'onngoing',
            model: 'returnitem',  // Assuming the model name for returnitem
        }
    })
    .populate('moneyreceipt')
    .populate('generalinreceipt')
    .populate('farmaitemreceipt');



    if (receiptEdit) {
      res.render('print2', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.get('/print3/:id', async (req, res) => {
  try {
    const receiptEdit = await loadBillReceipt(req.params.id);

    if (!receiptEdit) {
      return res.status(404).send('Product not found');
    }

    res.render('print3', {
      receiptEdit
    });

  } catch (error) {

    console.error(error);

    res.status(500).send('Internal Server Error');

  }
});
router.get('/returnitem/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('scaffoldingitemreceipt')
    .populate({
      path: 'generalitemreceipt',
      populate: {
          path: 'onngoing',
          model: 'returnitem', 
      }
  })
    .populate('farmaitemreceipt');

    
    if (receiptEdit) {
      res.render('returnitem', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.get('/returngeneralitem/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('scaffoldingitemreceipt')
    .populate({
      path: 'generalitemreceipt',
      populate: {
          path: 'onngoing',
          model: 'returnitem', 
      }
  })
    .populate('farmaitemreceipt');

    
    if (receiptEdit) {
      res.render('returngeneralitem', { receiptEdit });
    } else {
      
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.get('/returnfarmaitem/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('scaffoldingitemreceipt')
    .populate({
      path: 'generalitemreceipt',
      populate: {
          path: 'onngoing',
          model: 'returnitem', 
      }
  })
    .populate('farmaitemreceipt');

    
    if (receiptEdit) {
      res.render('returnfarmaitem', { receiptEdit });
    } else {
      
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/scaffolding/return/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('scaffoldingitemreceipt')
    .populate({
      path: 'generalitemreceipt',
      populate: {
          path: 'onngoing',
          model: 'returnitem', 
      }
  })
    .populate('farmaitemreceipt');

    
    if (receiptEdit) {
     res.render('scaffoldingReturnForm', { receiptEdit });

    } else {
      
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/returnscaffoldingitem/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('scaffoldingitemreceipt')
    .populate({
      path: 'generalitemreceipt',
      populate: {
          path: 'onngoing',
          model: 'returnitem', 
      }
  })
    .populate('farmaitemreceipt');

    
    if (receiptEdit) {
      res.render('returnscaffoldingitem', { receiptEdit });
    } else {
      
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/savereturngeneralitem/:id', async (req, res) => {
  try {
    console.log(req.body);
    const receiptIdd = req.params.id;
    const itemName = ensureArray(req.body['itemname[]']);
    const Comment = ensureArray(req.body['Comment[]']);
    const quantity = ensureArray(req.body['quantity[]']);
    const idd = ensureArray(req.body['idd[]']);

    const datetimeshow = req.body.datetimeshow + 'Z';
    const datetimeactual = req.body.datetimeactual + 'Z';

    for (let i = 0; i < itemName.length; i++) {
      const currentItemName = itemName[i];
      const currentQuantity = parseInt(quantity[i]);
      const currentIdd = idd[i];
      const currentComment = Comment[i];

      if (currentQuantity) {
        try {
          const returnData = await returnitem.create({
            Itemname: currentItemName,
            comment: currentComment,
            quantity: currentQuantity,
            returndateAt: datetimeshow,
            receipt : receiptIdd,
            returndateActual: moment(datetimeactual).toISOString(),
            ongoing: currentIdd,
            mtTick : req.body.mtTick,
          });

          const existingClient = await productModel.findOne({
            itemName: currentItemName,
          });

          if (existingClient) {
            // If existingClient is found, update the single document
            existingClient.workingQuantity += currentQuantity;
            await existingClient.save();
            console.log('workingQuantity updated successfully');
          } else {
            console.log('Client not found in the database');
          }

          const receiptEdit = await ttreceipt.findOne({ _id: receiptIdd });
          receiptEdit.generalinreceipt.push(returnData.id);
          await receiptEdit.save();

          const Addin = await generalout.findOne({ _id: currentIdd });
          if (Addin) {
            Addin.onngoing.push(returnData.id);
            await Addin.save();
            console.log('Added return item to generalout successfully');
          } else {
            console.log(`General Out Item with id ${currentIdd} not found.`);
          }
          

          console.log('done');
          console.log(`Data for ${currentItemName} saved successfully`);
        } catch (error) {
          console.error(`Error saving data for ${currentItemName}:`, error);
        }
      }
    }

    res.redirect(`/return/${receiptIdd}`);
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
}); 


router.post('/savereturnfarmaitem/:id', async (req, res) => {
  try {
    console.log(req.body);
    const receiptIdd = req.params.id;
    
    // Ensure all values are arrays (defaulting to empty arrays if not provided)
    const itemName = ensureArray(req.body['itemname[]'] || []);
    const Comment = ensureArray(req.body['Comment[]'] || []);
    const quantity = ensureArray(req.body['quantity[]'] || []);
    const idd = ensureArray(req.body['idd[]'] || []);
    
    // Ensuring that the plate quantities are handled as arrays
    const plate9 = ensureArray(req.body['quantity9[]'] || []);
    const plate12 = ensureArray(req.body['quantity12[]'] || []);
    const plate15 = ensureArray(req.body['quantity15[]'] || []);
    const plate18 = ensureArray(req.body['quantity18[]'] || []);
    const plate21 = ensureArray(req.body['quantity21[]'] || []);
    const plate24 = ensureArray(req.body['quantity24[]'] || []);
    const plate27 = ensureArray(req.body['quantity27[]'] || []);
    
    // Handling the date values
    const datetimeshow = req.body.datetimeshow ? req.body.datetimeshow + 'Z' : null;
    const datetimeactual = req.body.datetimeactual ? req.body.datetimeactual + 'Z' : null;

    // Loop through all entries to create the farmain records
    for (let i = 0; i < idd.length; i++) {
      const currentQuantity = parseInt(quantity[i]) || 0;
      const currentIdd = idd[i] || null;
      const currentComment = Comment[i] || '';
      
      // Ensure the current plate quantities are correctly assigned
      const currentPlate9 = plate9[i] || 0;
      const currentPlate12 = plate12[i] || 0;
      const currentPlate15 = plate15[i] || 0;
      const currentPlate18 = plate18[i] || 0;
      const currentPlate21 = plate21[i] || 0;
      const currentPlate24 = plate24[i] || 0;
      const currentPlate27 = plate27[i] || 0;

      // Only process if the quantity is greater than 0
      if (currentQuantity > 0) {
        try {
          const returnData = await farmain.create({
            comment: currentComment,
            noofsetsfarma: currentQuantity,
            returndateAt: datetimeshow,
            receipt: receiptIdd,
            plate9inchfarma: currentPlate9,
            plate12inchfarma: currentPlate12,
            plate15inchfarma: currentPlate15,
            plate18inchfarma: currentPlate18,
            plate21inchfarma: currentPlate21,
            plate24inchfarma: currentPlate24,
            plate27inchfarma: currentPlate27,
            ongoing: currentIdd,
            mtTick : req.body.mtTick,
          });

          // Update generalinreceipt in ttreceipt
          const receiptEdit = await ttreceipt.findOne({ _id: receiptIdd });
          if (receiptEdit) {
            receiptEdit.farmainreceipt.push(returnData.id);
            await receiptEdit.save();
          }

          // Update onngoing in generalout
          const Addin = await farmaout.findOne({ _id: currentIdd });
          if (Addin) {
            Addin.onngoing.push(returnData.id);
            await Addin.save();
          }

        } catch (error) {
          console.error("Error in creating farmain entry:", error);
        }
      }
    }

    console.log('Processing completed');
    res.redirect(`/return/${receiptIdd}`);

  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.post('/saveScaffoldingReturn/:id', async (req, res) => {

  const session = await mongoose.startSession();

  try {
    console.log(req.body);

    const receiptIdd = req.params.id;

    const itemName = ensureArray(req.body['itemname[]'] || []);
    const Comment = ensureArray(req.body['Comment[]'] || []);
    const quantity = ensureArray(req.body['quantity[]'] || []);
    const idd = ensureArray(req.body['idd[]'] || []);

    const cuplock10ftQty = ensureArray(req.body['cuplock10ftQty[]'] || []);
    const cuplock5ftQty = ensureArray(req.body['cuplock5ftQty[]'] || []);
    const cuplock8ftQty = ensureArray(req.body['cuplock8ftQty[]'] || []);

    const ledger5ftQty = ensureArray(req.body['ledger5ftQty[]'] || []);
    const ledger3ftQty = ensureArray(req.body['ledger3ftQty[]'] || []);
    const ledger6ft5inQty = ensureArray(req.body['ledger6ft5inQty[]'] || []);

    const pinscaffoldingQty = ensureArray(req.body['pinscaffoldingQty[]'] || []);
    const woodenChaliQty = ensureArray(req.body['woodenChaliQty[]'] || []);
    const steelChaliQty = ensureArray(req.body['steelChaliQty[]'] || []);
    const wheelQty = ensureArray(req.body['wheelQty[]'] || []);

    // NEW ITEMS
    const basejackQty = ensureArray(req.body['basejackQty[]'] || []);
    const ledger1_5ftQty = ensureArray(req.body['ledger1_5ftQty[]'] || []);

    const datetimeshow = req.body.datetimeshow
      ? req.body.datetimeshow + 'Z'
      : null;

    const datetimeactual = req.body.datetimeactual
      ? req.body.datetimeactual + 'Z'
      : null;


    await session.withTransaction(async () => {

      for (let i = 0; i < idd.length; i++) {

        const currentQuantity = Number(quantity[i]) || 0;
        const currentIdd = idd[i] || null;
        const currentComment = Comment[i] || '';

        const currentCuplock10ft = Number(cuplock10ftQty[i]) || 0;
        const currentCuplock5ft = Number(cuplock5ftQty[i]) || 0;
        const currentCuplock8ft = Number(cuplock8ftQty[i]) || 0;

        const currentLedger5ft = Number(ledger5ftQty[i]) || 0;
        const currentLedger3ft = Number(ledger3ftQty[i]) || 0;
        const currentLedger6ft5in = Number(ledger6ft5inQty[i]) || 0;

        const currentPinScaffolding = Number(pinscaffoldingQty[i]) || 0;
        const currentWoodenChali = Number(woodenChaliQty[i]) || 0;
        const currentSteelChali = Number(steelChaliQty[i]) || 0;
        const currentWheel = Number(wheelQty[i]) || 0;

        // NEW ITEMS
        const currentBaseJack = Number(basejackQty[i]) || 0;
        const currentLedger1_5ft = Number(ledger1_5ftQty[i]) || 0;


        if (currentQuantity > 0) {

          if (!currentIdd) {
            throw new Error(`Missing scaffolding ID for return row ${i + 1}`);
          }

          // =====================================
          // SAVE SCAFFOLDING RETURN RECORD
          // =====================================

          const [returnData] = await scaffoldingin.create([{

            comment: currentComment,

            Dateandtimescaffoldingreturn: datetimeshow,

            mtTick: req.body.mtTick,

            parentOut: currentIdd,

            cuplock10ftno: currentCuplock10ft,
            cuplock5ftno: currentCuplock5ft,
            cuplock8ftno: currentCuplock8ft,

            ledger5ftno: currentLedger5ft,
            ledger3ftno: currentLedger3ft,
            currentLedger6ft5in: currentLedger6ft5in,

            pinscaffoldingno: currentPinScaffolding,

            // NEW ITEMS
            basejackno: currentBaseJack,
            ledger1_5ftno: currentLedger1_5ft,

            woodernchaliscaffolding: currentWoodenChali,
            steelchalscaffolding: currentSteelChali,
            wheelscaffolding: currentWheel,

            quantityscaffolding: currentQuantity

          }], { session });


          // =====================================
          // LINK RETURN TO ORIGINAL SCAFFOLDING OUT
          // =====================================

          const scaffoldingoutreceipt = await scaffoldingout
            .findById(currentIdd)
            .session(session);

          if (!scaffoldingoutreceipt) {
            throw new Error(`Original scaffolding record not found: ${currentIdd}`);
          }

          scaffoldingoutreceipt.returnscaffolding =
            scaffoldingoutreceipt.returnscaffolding || [];

          scaffoldingoutreceipt.returnscaffolding.push(returnData._id);

          await scaffoldingoutreceipt.save({ session });


          // =====================================
          // RESTORE NEW ITEMS TO INVENTORY
          // =====================================

          // BASE JACK
          if (currentBaseJack > 0) {

            const baseJackProduct = await productModel.findOneAndUpdate(
              { itemName: 'Base Jack' },
              { $inc: { workingQuantity: currentBaseJack } },
              { new: true, session }
            );

            if (!baseJackProduct) {
              throw new Error('Base Jack inventory item not found');
            }
          }


          // LEDGER 1.5FT
          if (currentLedger1_5ft > 0) {

            const ledger1_5ftProduct = await productModel.findOneAndUpdate(
              { itemName: 'Ledger 1.5ft' },
              { $inc: { workingQuantity: currentLedger1_5ft } },
              { new: true, session }
            );

            if (!ledger1_5ftProduct) {
              throw new Error('Ledger 1.5ft inventory item not found');
            }
          }


          console.log('Scaffolding return saved:', returnData._id);

        }
      }

    });


    console.log('Scaffolding return processing completed successfully');

    res.redirect(`/return/${receiptIdd}`);

  } catch (error) {

    console.error('Error in scaffolding return route:', error);

    res.status(500).send(
      `Error saving scaffolding return: ${error.message}`
    );

  } finally {

    await session.endSession();

  }

});



router.get('/scaffolding/delete/:id', async (req, res) => {

  const session = await mongoose.startSession();

  try {
    const returnId = req.params.id;

    await session.withTransaction(async () => {

      // =====================================
      // FIND RETURN RECORD
      // =====================================

      const returnEntry = await scaffoldingin
        .findById(returnId)
        .session(session);

      if (!returnEntry) {
        const error = new Error('Return entry not found.');
        error.statusCode = 404;
        throw error;
      }

      // =====================================
      // FIND ORIGINAL SCAFFOLDING OUT RECORD
      // =====================================

      // Correct schema field is parentOut (capital O).
      let parentOut = null;

      if (returnEntry.parentOut) {
        parentOut = await scaffoldingout
          .findById(returnEntry.parentOut)
          .session(session);
      }

      // Fallback for older records without parentOut
      if (!parentOut) {
        parentOut = await scaffoldingout
          .findOne({
            returnscaffolding: returnEntry._id
          })
          .session(session);
      }

      if (!parentOut) {
        const error = new Error(
          'Original scaffolding record not found. Return was not deleted.'
        );
        error.statusCode = 404;
        throw error;
      }

      console.log('Deleting return:', returnId);
      console.log('Parent scaffolding:', parentOut._id);

      // =====================================
      // INVENTORY MAPPING
      // =====================================

      const inventoryMapping = [

        {
          name: 'Cuplock 10ft',
          field: 'cuplock10ftno'
        },
        {
          name: 'Cuplock 5ft',
          field: 'cuplock5ftno'
        },
        {
          name: 'Cuplock 8ft',
          field: 'cuplock8ftno'
        },
        {
          name: 'Ledger 5ft',
          field: 'ledger5ftno'
        },
        {
          name: 'Ledger 3ft',
          field: 'ledger3ftno'
        },
        {
          name: 'Ledger 6.5ft',
          field: 'currentLedger6ft5in'
        },
        {
          name: 'Pin',
          field: 'pinscaffoldingno'
        },
        {
          name: 'Wheel',
          field: 'wheelscaffolding'
        },
        {
          name: 'Woodern Chali',
          field: 'woodernchaliscaffolding'
        },
        {
          name: 'Steel Chali',
          field: 'steelchalscaffolding'
        },

        // NEW ITEMS

        {
          name: 'Base Jack',
          field: 'basejackno'
        },
        {
          name: 'Ledger 1.5ft',
          field: 'ledger1_5ftno'
        }

      ];


      // =====================================
      // DEDUCT RETURNED QUANTITIES
      // =====================================

      for (const item of inventoryMapping) {

        const returnedQuantity =
          Number(returnEntry[item.field]) || 0;

        if (returnedQuantity < 0) {
          throw new Error(
            `Invalid returned quantity for ${item.name}`
          );
        }

        if (returnedQuantity === 0) {
          continue;
        }

        // Deduct the quantity previously added
        // when this return was recorded.

        const updatedProduct = await productModel.findOneAndUpdate(

          {
            itemName: item.name,
            workingQuantity: {
              $gte: returnedQuantity
            }
          },

          {
            $inc: {
              workingQuantity: -returnedQuantity
            }
          },

          {
            new: true,
            session
          }

        );

        if (!updatedProduct) {

          const productExists = await productModel
            .findOne({ itemName: item.name })
            .session(session);

          if (!productExists) {
            throw new Error(
              `Inventory item not found: ${item.name}`
            );
          }

          throw new Error(
            `Insufficient available stock to delete this return for ${item.name}. Available: ${productExists.workingQuantity}, required: ${returnedQuantity}.`
          );
        }

        console.log(
          `Deducted ${returnedQuantity} ${item.name} from inventory.`
        );

      }


      // =====================================
      // REMOVE RETURN REFERENCE FROM PARENT
      // =====================================

      parentOut.returnscaffolding =
        (parentOut.returnscaffolding || []).filter(
          id => String(id) !== String(returnEntry._id)
        );

      await parentOut.save({ session });


      // =====================================
      // DELETE RETURN RECORD
      // =====================================

      await scaffoldingin.deleteOne(
        { _id: returnEntry._id },
        { session }
      );

      console.log('Scaffolding return deleted successfully.');

    });


    // =====================================
    // REDIRECT AFTER SUCCESS
    // =====================================

    res.redirect('back');

  } catch (error) {

    console.error(
      'Error while deleting scaffolding return:',
      error
    );

    res.status(error.statusCode || 500).send(
      `Unable to delete return: ${error.message}`
    );

  } finally {

    await session.endSession();

  }

});






router.post('/savereturnitem/:id', async (req, res) => {
  try {
  
    console.log(req.body);
receiptIdd =  req.params.id;
    const itemName = ensureArray(req.body['itemname[]']);
    const Comment = ensureArray(req.body['Comment[]']);
    const quantity = ensureArray(req.body['quantity[]']);
    const idd = ensureArray(req.body['idd[]']);
    const value = ensureArray(req.body['check[]']);
    const height = ensureArray(req.body['height[]']);

const datetimeshow = req.body.datetimeshow + 'Z'
const datetimeactual = req.body.datetimeactual + 'Z'
    for (let i = 0; i < itemName.length; i++) {

      const currentItemName = itemName[i];
      const currentQuantity = parseInt(quantity[i]);
      const currentIdd = idd[i];
      const currentComment = Comment[i]  ;
      const currentvalue = value[i];
      const currentheight = height[i];
      
      if(currentQuantity){
        

      try 
      {       
        const returnData = await returnitem.create({
          Itemname: currentItemName,
          comment: currentComment,
          quantity: currentQuantity,
          returndateAt: datetimeshow,
          returndateActual: moment(req.body.datetimeactual).toISOString(),
          ongoing: currentIdd,
        }); 

        const existingClient = await productModel.find({
          itemName: currentItemName,
         
        });

        if (existingClient) 
        {
          existingClient.workingQuantity = existingClient.workingQuantity + currentQuantity;
          await existingClient.save();
          console.log('workingQuantity updated successfully');
        }
         else {
          console.log('Client not found in the database');
        }

        const receiptId = req.params.id;
        const receiptEdit = await ttreceipt.findOne({ _id: receiptId })

if(currentvalue == 1){

        receiptEdit.generalinreceipt.push(returnData.id);  
        await receiptEdit.save();

        const Addin = await generalout.findOne({ _id: currentIdd });
        console.log(Addin);



        Addin.onngoing.push(returnData.id);
        await Addin.save();

        console.log('done');
        console.log(`Data for ${currentItemName} saved successfully`);
}
if(currentvalue == 2){


  receiptEdit.scaffoldinginreceipt.push(returnData.id);  
  await receiptEdit.save();

console.log(receiptEdit);

  const Addin = await scaffoldingout.findOne({ _id: currentIdd });
  console.log(Addin);

  
  Addin.onngoing.push(returnData.id);
  await Addin.save();

  await Daybook.create({
      daybookinandout: `Return items saved for receipt ${receiptIdd}: ${itemSummary.join(', ')}`,
      Dateandtimedaybook: new Date(), // using native Date()
      maker: req.user.username
    });
    

  console.log('done');
  console.log(`Data for ${currentItemName} saved successfully`);


}


      } 
      catch (error) {
        console.error(`Error saving data for ${currentItemName}:`, error);
      }
    }
    }

    
    



    res.redirect(`/return/${receiptIdd}`);

  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.post('/savereturnscaffoldingitem/:id', async (req, res) => {
  try {
    console.log(req.body);
    const receiptIdd = req.params.id;
    const itemName = ensureArray(req.body['itemname[]']);
    const Comment = ensureArray(req.body['Comment[]']);
    const quantity = ensureArray(req.body['quantity[]']);
    const idd = ensureArray(req.body['idd[]']);

    const datetimeshow = req.body.datetimeshow + 'Z';
    const datetimeactual = req.body.datetimeactual + 'Z';

    for (let i = 0; i < itemName.length; i++) {
      const currentItemName = itemName[i];
      const currentQuantity = parseInt(quantity[i]);
      const currentIdd = idd[i];
      const currentComment = Comment[i];

      if (currentQuantity) {
        try {
          const returnData = await returnitem.create({
            Itemname: currentItemName,
            comment: currentComment,
            quantity: currentQuantity,
            returndateAt: datetimeshow,
            returndateActual: moment(datetimeactual).toISOString(),
            ongoing: currentIdd,
          });

          const existingClient = await productModel.findOne({
            itemName: currentItemName,
          });

          if (existingClient) {
            // If existingClient is found, update the single document
            existingClient.workingQuantity += currentQuantity;
            await existingClient.save();
            console.log('workingQuantity updated successfully');
          } else {
            console.log('Client not found in the database');
          }

          const receiptEdit = await ttreceipt.findOne({ _id: receiptIdd });

          receiptEdit.scaffoldinginreceipt.push(returnData.id);
          await receiptEdit.save();

          const Addin = await scaffoldingout.findOne({ _id: currentIdd });
          Addin.onngoing.push(returnData.id);
          await Addin.save();

          console.log('done');
          console.log(`Data for ${currentItemName} saved successfully`);
        } catch (error) {
          console.error(`Error saving data for ${currentItemName}:`, error);
        }
      }
    }

    res.redirect(`/return/${receiptIdd}`);
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


const moment = require('moment-timezone');
const additionalcharges = require('./additionalcharges');





router.get('/addmoney/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('receiptclientsitename')
    .populate('scaffoldingitemreceipt')
    .populate('generalitemreceipt')
    .populate('generalitemreceipt')
    .populate('moneyreceipt');


    if (receiptEdit) {
      res.render('addmoney', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.get('/editadditionalcharges/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('additionalcharges')
  


    if (receiptEdit) {
      res.render('editadditionalcharges', { receiptEdit }); // Pass the product information as an object
    } 
    else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.get('/deleteadditionalcharges/:id/', isLoggedIn, async (req, res) => {
  try {
    const userId = req.params.id;

    // Find and delete the additional charge
    const productEdit = await additionalcharge.findOneAndDelete({ _id: userId });

    if (!productEdit) {
      return res.status(404).send('Product not found');
    }

    await Daybook.create({
  daybookinandout: `Additional charge deleted. Charge: ${productEdit.additionalchargesName}, Cost: ₹${productEdit.additionalchargesCost}.`,
  Dateandtimedaybook: moment.utc().toDate(),
  maker: req.user.username
});

    // Redirect to the associated receipt
    res.redirect(`/editadditionalcharges/${productEdit.recieptt}`);
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.post("/updateprice", isLoggedIn, async (req, res) => {
  try {

    const { id, field, value } = req.body;

    await productModel.findByIdAndUpdate(id, {
      [field]: Number(value)
    });

    await Daybook.create({
      daybookinandout: `${field} updated to ₹${value}.`,
      Dateandtimedaybook: moment.utc().toDate(),
      maker: req.user.username
    });

    res.json({ success: true });

  } catch (err) {
    console.log(err);
    res.json({ success: false });
  }
});




router.get('/deletetransportoffice/:id/', async (req, res) => {
  try {
    const userId = req.params.id;
    
    // Find and delete the additional charge by ID
    const productEdit = await transport.findOneAndDelete({ _id: userId });

    // If the additional charge is not found, send a 404 response
    if (!productEdit) {
      return res.status(404).send('Product not found');
    }

    // Redirect to the edit page of the associated receipt
    res.redirect(`/transportinfo`);
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/correct/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const generalEdit = await generalout.findOne({ _id: receiptId });


    if (generalEdit) {
      res.render('updategeneral', { generalEdit }); // Pass the product information as an object
    } 
    else
     {
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.get('/flagreceipt/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const generalEdit = await ttreceipt.findOne({ _id: receiptId });

    
    

    if (generalEdit) {
      res.render('flagreceipt', { generalEdit }); 
    } 
    else
     {
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

// Mark a receipt sorted, or (?undo=1) back to "to sort"; then return to the tab it was clicked on
router.get('/addtosorted/:id', isLoggedIn, async (req, res) => {
  try {
    const receiptId = req.params.id;
    const generalEdit = await ttreceipt.findOne({ _id: receiptId });

    if (generalEdit) {
      await ttreceipt.findByIdAndUpdate(receiptId, { sort: req.query.undo === '1' ? 0 : 1 });
      const from = String(req.get('Referer') || '').match(/\/(ttsortall|ttunsortall)\b/);
      res.redirect(from ? '/' + from[1] : '/ttsortall');
    } else {
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/adddropbox/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const generalEdit = await ttreceipt.findOne({ _id: receiptId });

    
    

    if (generalEdit) {
      res.render('adddropbox', { generalEdit }); 
    } 
    else
     {
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.get('/whatsappsend/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    
    const generalEdit = await ttreceipt.findOne({ _id: receiptId });

    
    

    if (generalEdit) {
      res.render('adddropbox', { generalEdit }); 
    } 
    else
     {
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.get('/transport/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const generalEdit = await ttreceipt.findOne({ _id: receiptId });

    
    

    if (generalEdit) {
      res.render('transport', { generalEdit }); 
    } 
    else
     {
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/savetransport', async (req, res) => {
  try {

    
      console.log(req.body);
      const generalEdit = await transport.create({ name: req.body.transportName , phoneNumber: req.body.phoneNumber , plateNumber : req.body.plateNumber});

   
    res.redirect(`/transportinfo`);
    



  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.post('/transport/:id/toggle', async (req, res) => {
  try {
       console.log(req.body);
    const productId = req.params.id;
  const { transport, transportColor, transportdate } = req.body;

    const updatedReceipt = await ttreceipt.findByIdAndUpdate(
  productId,
  {
    transport,
    transportColor,
    transportdate
  },
  { new: true }
);

    if (!updatedReceipt) {
      return res.status(404).json({ error: 'Receipt not found' });
    }

    // ✅ Fetch client name
    const client = await Client.findById(updatedReceipt.receiptclientname).select('clientName');

    // ✅ Emit with client name & challan number
    const io = req.app.get('io');
    io.emit('transportUpdated', {
      receiptId: updatedReceipt.receiptChallannumber ,
      clientName: client?.clientName || 'Unknown',
      status: transport,
      time: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    });

    res.json({ success: true, updatedReceipt });
  } catch (error) {
    console.error('Transport toggle error:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});







router.get('/correctscaffolding/:id', isLoggedIn, async (req, res) => {
  try {
    const receiptId = req.params.id;

    // The scaffolding entry, and the receipt it belongs to (for the heading and back links)
    const [scaffoldingEdit, parentReceipt] = await Promise.all([
      scaffoldingout.findOne({ _id: receiptId }),
      ttreceipt.findOne({ scaffoldingitemreceipt: receiptId }).select('receiptChallannumber').lean()
    ]);

    if (scaffoldingEdit) {
      res.render('updatescaffolding', { scaffoldingEdit, parentReceipt, saved: req.query.saved === '1' });
    }
    else
     {
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.get('/correctfarma/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const scaffoldingEdit = await farmaout.findOne({ _id: receiptId });

console.log('ok');
    if (scaffoldingEdit) {
      res.render('updatefarma', { scaffoldingEdit }); // Pass the product information as an object
    } 
    else
     {
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/saveupdatefarma/:id', async (req, res) => {
  try {
    const receiptId = req.params.id; // Get the receipt ID from the URL parameter
   
    const datetimefarma = ensureArray(req.body['datetimefarma[]']);
    const length1farma = ensureArray(req.body['length1[]']);
    const length2farma = ensureArray(req.body['length2[]']);
    const quantityfarma = ensureArray(req.body['quantityfarma[]']);
    const ratefarma = ensureArray(req.body['ratefarma[]']);


    const heightfarmaa = ensureArray(req.body['heightfarma[]']);


    const farmaplate9inch = ensureArray(req.body['farmaplate9inch[]']);
    const farmaplate12inch = ensureArray(req.body['farmaplate12inch[]']);
    const farmaplate15inch = ensureArray(req.body['farmaplate15inch[]']);
    const farmaplate18inch = ensureArray(req.body['farmaplate18inch[]']);
    const farmaplate21inch = ensureArray(req.body['farmaplate21inch[]']);
    const farmaplate24inch = ensureArray(req.body['farmaplate24inch[]']);
    const farmaplate27inch = ensureArray(req.body['farmaplate27inch[]']);


    const generalEdit = await farmaout.findOne({ _id: receiptId });

const updateData = {
  Dateandtimefarma: datetimefarma.map(dt => dt + 'Z'), // Assuming 'Z' is necessary for the format
  length1farma: Array.isArray(length1farma) ? length1farma.join(',') : length1farma, // Convert array to string
  length2farma: Array.isArray(length2farma) ? length2farma.join(',') : length2farma, // Convert array to string
  heightfarma: Array.isArray(heightfarmaa) ? heightfarmaa.join(',') : heightfarmaa, // Convert array to string
  plate9inchfarma: Array.isArray(farmaplate9inch) ? farmaplate9inch.join(',') : farmaplate9inch, // Convert array to string
  plate12inchfarma: Array.isArray(farmaplate12inch) ? farmaplate12inch.join(',') : farmaplate12inch,
  plate15inchfarma: Array.isArray(farmaplate15inch) ? farmaplate15inch.join(',') : farmaplate15inch,
  plate18inchfarma: Array.isArray(farmaplate18inch) ? farmaplate18inch.join(',') : farmaplate18inch,
  plate21inchfarma: Array.isArray(farmaplate21inch) ? farmaplate21inch.join(',') : farmaplate21inch,
  plate24inchfarma: Array.isArray(farmaplate24inch) ? farmaplate24inch.join(',') : farmaplate24inch,
  plate27inchfarma: Array.isArray(farmaplate27inch) ? farmaplate27inch.join(',') : farmaplate27inch,
  rentpersetfarma: Array.isArray(ratefarma) ? ratefarma.join(',') : ratefarma,
  noofsetsfarma: Array.isArray(quantityfarma) ? quantityfarma.join(',') : quantityfarma,
};


    const updatedProduct = await farmaout.findByIdAndUpdate(
      receiptId,
      updateData,
      { new: true } 
    );

    console.log(updatedProduct); // Log the updated document for debugging
    console.log('updatedProduct');
    // Redirect after successful update
    res.redirect(`/ttreceiptall`);
  } catch (error) {
    
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.post('/generalupdatee/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;
    
console.log(req.body);
    const generalEdit = await generalout.findOne({ _id: receiptId });
   

    // Update data from req.body
    const updateData = {
      Dateandtime: req.body['datetime[]'],
      Quantity: req.body['quantity[]'],
      rent: req.body['rent[]'],
      itemoutname: req.body['item[]'],
    };

console.log(updateData);
    const updatedProduct = await generalout.findByIdAndUpdate(
      receiptId,
      updateData,
      { new: true }
    );
    console.log(updatedProduct);
   
    res.redirect(`/ttreceiptall`);
    

  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.post('/api/flag/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { flag } = req.body;

    if (!['on', 'off'].includes(flag)) {
      return res.status(400).json({ error: 'Invalid flag value' });
    }

    const updated = await ttreceipt.findByIdAndUpdate(
      id,
      { flag },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ error: 'Receipt not found' });
    }

    const client = await Client.findById(updated.receiptclientname).select('clientName');

    // Emit full info
    const io = req.app.get('io');
    io.emit('flagMade', {
      challanNo: updated.receiptChallannumber,
      status: updated.flag,
      clientName: client?.clientName || 'Unknown',
      time: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    });

    res.json({ message: 'Flag updated', flag: updated.flag });
  } catch (err) {
    console.error('Error updating flag:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});




router.post('/saveflag/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;
    
      console.log(req.body);
    const generalEdit = await ttreceipt.findOne({ _id: receiptId });
   
    const updateData = {
      flagdate: req.body.datetimeactual,
      flag : req.body.toggle,
      flagcomment: req.body.flagactual,     
    };

    const updatedProduct = await ttreceipt.findByIdAndUpdate(
      receiptId,
      updateData,
      { new: true }
    );

    
    console.log(updatedProduct);
   
    res.redirect(`/ttreceiptall`);
    



  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.post('/buy', async (req, res) => {

    const toArray = value => {
        if (value === undefined || value === null) return [];
        return Array.isArray(value) ? value : [value];
    };

    try {
        const {
            supplier,
            supplierAddress,
            phone,
            invoiceno,
            datetimereceipt,
            remarks
        } = req.body;

        // =========================================
        // MATERIALS
        // =========================================

        const itemArray = toArray(req.body['item[]']);
        const quantityArray = toArray(req.body['quantity[]']);
        const purchaseRateArray = toArray(req.body['purchaseRate[]']);

        const items = itemArray
            .map((itemName, index) => ({
                itemName: String(itemName || '').trim(),
                quantity: Number(quantityArray[index]) || 0,
                price: Number(purchaseRateArray[index]) || 0
            }))
            .filter(item => item.itemName !== '');

        const materialTotal = items.reduce(
            (sum, item) => sum + item.quantity * item.price,
            0
        );

        // =========================================
        // ADDITIONAL CHARGES
        // =========================================

        const chargeDescriptionArray =
            toArray(req.body['chargeDescription[]']);

        const chargeAmountArray =
            toArray(req.body['chargeAmount[]']);

        const additionalCharges = chargeDescriptionArray
            .map((description, index) => ({
                description: String(description || '').trim(),
                amount: Number(chargeAmountArray[index]) || 0
            }))
            .filter(charge =>
                charge.description !== '' && charge.amount > 0
            );

        const additionalChargesTotal = additionalCharges.reduce(
            (sum, charge) => sum + charge.amount,
            0
        );

        const totalAmount = materialTotal + additionalChargesTotal;

        // =========================================
        // PAYMENTS MADE NOW
        // =========================================

        const paymentModeArray = toArray(req.body['paymentMode[]']);
        const paymentAmountArray = toArray(req.body['paymentAmount[]']);
        const paymentDateArray = toArray(req.body['paymentDate[]']);

        const validModes = ['cash', 'upi', 'bank', 'cheque', 'other'];

        const payments = paymentAmountArray
            .map((amountValue, index) => {

                const amount = Number(amountValue) || 0;

                if (amount <= 0) return null;

                const requestedMode = String(
                    paymentModeArray[index] || 'other'
                ).toLowerCase();

                const mode = validModes.includes(requestedMode)
                    ? requestedMode
                    : 'other';

                const suppliedDate = paymentDateArray[index];

                const parsedDate = suppliedDate
                    ? new Date(suppliedDate)
                    : new Date();

                return {
                    mode,
                    amount,
                    date: Number.isNaN(parsedDate.getTime())
                        ? new Date()
                        : parsedDate
                };

            })
            .filter(Boolean);

        const paidAmount = payments.reduce(
            (sum, payment) => sum + payment.amount,
            0
        );

        if (paidAmount > totalAmount) {
            return res.status(400).send(
                `Payment ₹${paidAmount.toFixed(2)} cannot exceed ` +
                `purchase total ₹${totalAmount.toFixed(2)}.`
            );
        }

        const pendingAmount = totalAmount - paidAmount;

        // =========================================
        // PURCHASE DATE
        // =========================================

        const parsedPurchaseDate = datetimereceipt
            ? new Date(datetimereceipt)
            : new Date();

        const purchaseDate = Number.isNaN(parsedPurchaseDate.getTime())
            ? new Date()
            : parsedPurchaseDate;

        // =========================================
        // SAVE PURCHASE AND MONEY OUT ENTRIES
        // TOGETHER IN ONE TRANSACTION
        // =========================================

        const session = await mongoose.startSession();

        try {

            await session.withTransaction(async () => {

                // Save purchase
                const [newBuy] = await buyitem.create([{

                    supplier,
                    supplierAddress,
                    phone,
                    invoiceNo: invoiceno || '',
                    date: purchaseDate,

                    items,

                    additionalCharges,
                    additionalChargesTotal,

                    totalAmount,
                    payments,
                    paidAmount,
                    pendingAmount,

                    remarks: remarks || '',
                    moneyreceipt: []

                }], { session });


                // =========================================
                // CREATE MONEY OUT LEDGER ENTRIES
                // =========================================

                const ledgerEntries = payments.map(payment => ({

                    inandout: 0, // 0 = MONEY OUT

                    amount: payment.amount,

                    Dateandtimeinandout: payment.date,

                    // Transaction category
                    transactionType: 'Material Buy',

                    comment:
                        `Purchase payment - ${supplier || 'Supplier'}` +
                        (invoiceno ? ` | Invoice: ${invoiceno}` : ''),

                    modeofpayment: payment.mode

                }));


                // =========================================
                // SAVE LEDGER ENTRIES
                // =========================================

                if (ledgerEntries.length > 0) {

                    const savedEntries = await moneyinandout.insertMany(
                        ledgerEntries,
                        { session }
                    );

                    // Link money entries with purchase
                    newBuy.moneyreceipt = savedEntries.map(
                        entry => entry._id
                    );

                    await newBuy.save({ session });
                }

            });

            console.log('Purchase and Material Buy ledger entries saved.');

            res.redirect('/ttdashboard');

        } finally {

            await session.endSession();

        }

    } catch (error) {

        console.error('Error saving purchase and money entries:', error);

        res.status(500).send(
            `Error saving purchase: ${error.message}`
        );

    }

});

// ======================================================
// ADD PAYMENT TO EXISTING PURCHASE
// ======================================================

router.post('/buy/:id/add-payment', async (req, res) => {

    const amount = Number(req.body.paymentAmount);

    const paymentMode = String(
        req.body.paymentMode || 'other'
    ).toLowerCase();

    const suppliedDate = req.body.paymentDate;

    const paymentDate = suppliedDate
        ? new Date(suppliedDate)
        : new Date();

    const validModes = ['cash', 'upi', 'bank', 'cheque', 'other'];

    if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).send('Enter a valid payment amount.');
    }

    if (!validModes.includes(paymentMode)) {
        return res.status(400).send('Select a valid payment mode.');
    }

    if (Number.isNaN(paymentDate.getTime())) {
        return res.status(400).send('Enter a valid payment date.');
    }

    const session = await mongoose.startSession();

    try {

        await session.withTransaction(async () => {

            const buy = await buyitem
                .findById(req.params.id)
                .session(session);

            if (!buy) {
                const error = new Error('Purchase not found.');
                error.statusCode = 404;
                throw error;
            }

            const total = Number(buy.totalAmount) || 0;
            const alreadyPaid = Number(buy.paidAmount) || 0;

            const pendingBeforePayment = Math.max(
                0,
                total - alreadyPaid
            );

            if (amount > pendingBeforePayment) {
                const error = new Error(
                    `Payment cannot exceed pending amount ₹${pendingBeforePayment.toFixed(2)}.`
                );

                error.statusCode = 400;
                throw error;
            }

            // =========================================
            // CREATE MONEY OUT LEDGER ENTRY
            // =========================================

            const [ledgerEntry] = await moneyinandout.create([{

                inandout: 0, // 0 = MONEY OUT

                amount,

                Dateandtimeinandout: paymentDate,

                // Transaction category
                transactionType: 'Material Buy',

                comment:
                    `Purchase payment - ${buy.supplier || 'Supplier'}` +
                    (buy.invoiceNo ? ` | Invoice: ${buy.invoiceNo}` : ''),

                modeofpayment: paymentMode

            }], { session });


            // =========================================
            // UPDATE PURCHASE PAYMENT HISTORY
            // =========================================

            buy.payments = buy.payments || [];

            buy.payments.push({
                mode: paymentMode,
                amount,
                date: paymentDate
            });


            // =========================================
            // UPDATE PAID AND PENDING AMOUNTS
            // =========================================

            buy.paidAmount = alreadyPaid + amount;

            buy.pendingAmount = Math.max(
                0,
                total - buy.paidAmount
            );


            // =========================================
            // LINK LEDGER TRANSACTION TO PURCHASE
            // =========================================

            buy.moneyreceipt = buy.moneyreceipt || [];

            buy.moneyreceipt.push(ledgerEntry._id);

            await buy.save({ session });

        });

        console.log('Supplier payment and Material Buy ledger entry saved.');

        res.redirect('/BUYALL');

    } catch (error) {

        console.error('Error recording supplier payment:', error);

        res.status(error.statusCode || 500).send(error.message);

    } finally {

        await session.endSession();

    }

});



// ======================================================
// OPEN ADD PAYMENT PAGE
// ======================================================

router.get('/addbuypayment/:id', async (req, res) => {

    try {

        const { id } = req.params;

        const buy =
            await buyitem.findById(id);


        if (!buy) {

            return res.status(404).send(
                "Purchase not found"
            );

        }


        res.render(
            'addbuypayment',
            {
                buy: buy
            }
        );


    } catch (error) {

        console.error(
            "Error loading payment page:",
            error
        );


        res.status(500).send(
            `Error loading payment page: ${error.message}`
        );

    }

});

// ======================================================
// OPEN ADD PAYMENT PAGE
// ======================================================

router.get('/addbuypayment/:id', async (req, res) => {

    try {

        const { id } = req.params;

        const buy =
            await buyitem.findById(id);


        if (!buy) {

            return res.status(404).send(
                "Purchase not found"
            );

        }


        res.render(
            'addbuypayment',
            {
                buy: buy
            }
        );


    } catch (error) {

        console.error(
            "Error loading payment page:",
            error
        );


        res.status(500).send(
            `Error loading payment page: ${error.message}`
        );

    }

});

router.get('/buyall', async (req, res) => {
    try {

        const Buy = await buyitem.find({});

        res.render('buyall', {
            Buy: Buy
        });

    } catch (error) {

        console.error("Error loading buy database:", error);

        res.status(500).send(
            `Error loading buy database: ${error.message}`
        );

    }
});

router.get('/deletebuy/:id', async (req, res) => {
    try {

        const { id } = req.params;

        console.log("Deleting purchase:", id);


        // Find and delete purchase
        const deletedBuy = await buyitem.findByIdAndDelete(id);


        // If purchase doesn't exist
        if (!deletedBuy) {

            return res.status(404).send(
                "Purchase not found"
            );

        }


        console.log(
            "Purchase deleted successfully:",
            deletedBuy._id
        );


        // Go back to Buy Database
        res.redirect('/BUYALL');


    } catch (error) {

        console.error(
            "Error deleting purchase:",
            error
        );

        res.status(500).send(
            `Error deleting purchase: ${error.message}`
        );

    }
});

// ======================================================
// EDIT BUY - OPEN PAGE
// ======================================================

router.get('/editbuy/:id', async (req, res) => {

    try {

        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).send("Invalid purchase ID");
        }

        const buy = await buyitem.findById(id);

        if (!buy) {
            return res.status(404).send("Purchase not found");
        }

        res.render('editbuy', {
            buy: buy
        });

    } catch (error) {

        console.error(
            "Error loading purchase for edit:",
            error
        );

        res.status(500).send(
            `Error loading purchase: ${error.message}`
        );

    }

});


// ======================================================
// EDIT BUY - SAVE CHANGES
// ======================================================

router.post('/editbuy/:id', async (req, res) => {

    try {

        const { id } = req.params;

        console.log("EDIT BUY BODY:", req.body);


        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).send("Invalid purchase ID");
        }


        const buy = await buyitem.findById(id);

        if (!buy) {
            return res.status(404).send("Purchase not found");
        }


        // ======================================================
        // BASIC DETAILS
        // ======================================================

        const {
            supplier,
            supplierAddress,
            phone,
            invoiceno,
            datetimereceipt,
            remarks
        } = req.body;


        // ======================================================
        // MATERIAL ARRAYS
        // ======================================================

        const itemArray = Array.isArray(req.body['item[]'])
            ? req.body['item[]']
            : req.body['item[]']
                ? [req.body['item[]']]
                : [];


        const quantityArray = Array.isArray(req.body['quantity[]'])
            ? req.body['quantity[]']
            : req.body['quantity[]']
                ? [req.body['quantity[]']]
                : [];


        const purchaseRateArray = Array.isArray(req.body['purchaseRate[]'])
            ? req.body['purchaseRate[]']
            : req.body['purchaseRate[]']
                ? [req.body['purchaseRate[]']]
                : [];


        // ======================================================
        // CREATE ITEMS
        // ======================================================

        const items = itemArray
            .map((itemName, index) => ({

                itemName: String(itemName || '').trim(),

                quantity:
                    Number(quantityArray[index]) || 0,

                price:
                    Number(purchaseRateArray[index]) || 0

            }))
            .filter(item =>
                item.itemName !== '' &&
                item.quantity > 0
            );


        // ======================================================
        // MATERIAL TOTAL
        // ======================================================

        const materialTotal = items.reduce(
            (total, item) => {

                return total +
                    (item.quantity * item.price);

            },
            0
        );


        // ======================================================
        // ADDITIONAL CHARGES
        // ======================================================

        const chargeDescriptionArray =
            Array.isArray(req.body['chargeDescription[]'])
                ? req.body['chargeDescription[]']
                : req.body['chargeDescription[]']
                    ? [req.body['chargeDescription[]']]
                    : [];


        const chargeAmountArray =
            Array.isArray(req.body['chargeAmount[]'])
                ? req.body['chargeAmount[]']
                : req.body['chargeAmount[]']
                    ? [req.body['chargeAmount[]']]
                    : [];


        const additionalCharges =
            chargeDescriptionArray
                .map((description, index) => ({

                    description:
                        String(description || '').trim(),

                    amount:
                        Number(chargeAmountArray[index]) || 0

                }))
                .filter(charge =>
                    charge.description !== '' &&
                    charge.amount > 0
                );


        // ======================================================
        // ADDITIONAL CHARGES TOTAL
        // ======================================================

        const additionalChargesTotal =
            additionalCharges.reduce(
                (total, charge) => {

                    return total + charge.amount;

                },
                0
            );


        // ======================================================
        // GRAND TOTAL
        // ======================================================

        const totalAmount =
            materialTotal +
            additionalChargesTotal;


        // ======================================================
        // PAYMENT ARRAYS
        // ======================================================

        const paymentModeArray =
            Array.isArray(req.body['paymentMode[]'])
                ? req.body['paymentMode[]']
                : req.body['paymentMode[]']
                    ? [req.body['paymentMode[]']]
                    : [];


        const paymentAmountArray =
            Array.isArray(req.body['paymentAmount[]'])
                ? req.body['paymentAmount[]']
                : req.body['paymentAmount[]']
                    ? [req.body['paymentAmount[]']]
                    : [];


        // ======================================================
        // CREATE PAYMENTS
        // ======================================================

        const payments =
            paymentModeArray
                .map((mode, index) => ({

                    mode: mode,

                    amount:
                        Number(paymentAmountArray[index]) || 0

                }))
                .filter(payment =>
                    payment.amount > 0
                );


        // ======================================================
        // PAID
        // ======================================================

        const paidAmount =
            payments.reduce(
                (total, payment) => {

                    return total + payment.amount;

                },
                0
            );


        // ======================================================
        // OVERPAYMENT CHECK
        // ======================================================

        if (paidAmount > totalAmount) {

            return res.status(400).send(
                `Payment amount ₹${paidAmount.toFixed(2)}
                cannot be greater than purchase total
                ₹${totalAmount.toFixed(2)}`
            );

        }


        // ======================================================
        // PENDING
        // ======================================================

        const pendingAmount =
            totalAmount - paidAmount;


        // ======================================================
        // UPDATE DOCUMENT
        // ======================================================

        buy.supplier =
            supplier || '';

        buy.supplierAddress =
            supplierAddress || '';

        buy.phone =
            phone || '';

        buy.invoiceNo =
            invoiceno || '';

        buy.date =
            datetimereceipt
                ? new Date(datetimereceipt)
                : buy.date;

        buy.items =
            items;

        buy.additionalCharges =
            additionalCharges;

        buy.additionalChargesTotal =
            additionalChargesTotal;

        buy.totalAmount =
            totalAmount;

        buy.payments =
            payments;

        buy.paidAmount =
            paidAmount;

        buy.pendingAmount =
            pendingAmount;

        buy.remarks =
            remarks || '';


        // ======================================================
        // SAVE
        // ======================================================

        await buy.save();


        console.log(
            "Purchase updated successfully:",
            buy._id
        );


        console.log(
            "Material Total:",
            materialTotal
        );

        console.log(
            "Additional Charges:",
            additionalChargesTotal
        );

        console.log(
            "Grand Total:",
            totalAmount
        );

        console.log(
            "Paid:",
            paidAmount
        );

        console.log(
            "Pending:",
            pendingAmount
        );


        // ======================================================
        // BACK TO BUY DATABASE
        // ======================================================

        res.redirect('/BUYALL');


    } catch (error) {

        console.error(
            "Error updating purchase:",
            error
        );

        res.status(500).send(
            `Error updating purchase: ${error.message}`
        );

    }

});


router.post('/savedropbox/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;
    
      console.log(req.body);
    const generalEdit = await ttreceipt.findOne({ _id: receiptId });
   
    const updateData = {
      dropboxdate: req.body.datetimeactual,
      dropbox : req.body.toggle,
      dropboxcomment: req.body.flagactual,     
    };

    const updatedProduct = await ttreceipt.findByIdAndUpdate(
      receiptId,
      updateData,
      { new: true }
    );

    
    console.log(updatedProduct);
   
    res.redirect(`/ttreceiptall`);
    



  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.post('/saveetransport/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;
    
      console.log(req.body);
    const generalEdit = await ttreceipt.findOne({ _id: receiptId });
   
    const updateData = {
      transportdate: req.body.datetimeactual,
      transport : req.body.toggle,
      transportcomment: req.body.flagactual,
    };
    // Keep the truck colour in step: switched on here = red truck (unless it is already red/green)
    if (req.body.toggle === 'on') {
      if (!generalEdit || !['red', 'green'].includes(generalEdit.transportColor)) updateData.transportColor = 'red';
    } else if (req.body.toggle === 'off') {
      updateData.transportColor = 'off';
    }

    const updatedProduct = await ttreceipt.findByIdAndUpdate(
      receiptId,
      updateData,
      { new: true }
    );
    console.log(updatedProduct);
   
    res.redirect(`/ttreceiptall`);
    



  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.post('/updatescaffolding/:id', isLoggedIn, async (req, res) => {

  const session = await mongoose.startSession();

  try {
    const receiptId = req.params.id;

    // Read the first value from form fields that may be arrays.
    const getValue = (key) => {
      const value = req.body[key];
      return Array.isArray(value) ? value[0] : value;
    };

    // Validate non-negative quantities.
    const getNumber = (value, fieldName) => {
      if (value === undefined || value === null || value === '') {
        return 0;
      }

      const number = Number(value);

      if (!Number.isFinite(number) || number < 0) {
        throw new Error(`Invalid quantity for ${fieldName}`);
      }

      return number;
    };

    await session.withTransaction(async () => {

      // =========================================
      // FIND EXISTING SCAFFOLDING RECORD
      // =========================================

      const existing = await scaffoldingout
        .findById(receiptId)
        .populate('returnscaffolding')
        .session(session);

      if (!existing) {
        throw new Error('Scaffolding record not found.');
      }

      console.log('Updating scaffolding:', receiptId);

      // =========================================
      // READ NEW ITEM QUANTITIES
      // =========================================

      const newStockValues = {

        cuplock10ftno: getNumber(
          getValue('Cuplock10ftscaffolding[]'),
          'Cuplock 10ft'
        ),

        cuplock5ftno: getNumber(
          getValue('Cuplock5ftscaffolding[]'),
          'Cuplock 5ft'
        ),

        cuplock8ftno: getNumber(
          getValue('Cuplock8ftscaffolding[]'),
          'Cuplock 8ft'
        ),

        ledger5ftno: getNumber(
          getValue('ledger5ftscaffolding[]'),
          'Ledger 5ft'
        ),

        ledger3ftno: getNumber(
          getValue('ledger3ftscaffolding[]'),
          'Ledger 3ft'
        ),

        ledger6ft5inchno: getNumber(
          getValue('ledger6.5ftscaffolding[]'),
          'Ledger 6.5ft'
        ),

        pinscaffoldingno: getNumber(
          getValue('pinscaffolding[]'),
          'Pin'
        ),

        wheelscaffolding: getNumber(
          getValue('wheelscaffolding[]'),
          'Wheel'
        ),

        woodernchaliscaffolding: getNumber(
          getValue('Woodernchali[]'),
          'Wooden Chali'
        ),

        steelchalscaffolding: getNumber(
          getValue('Steelchali[]'),
          'Steel Chali'
        ),

        // NEW ITEMS

        basejackno: getNumber(
          getValue('Basejackscaffolding[]'),
          'Base Jack'
        ),

        ledger1_5ftno: getNumber(
          getValue('ledger1.5ftscaffolding[]'),
          'Ledger 1.5ft'
        )
      };


      // =========================================
      // CHECK ALREADY RETURNED QUANTITIES
      // =========================================

      const returnedRecords = (
        existing.returnscaffolding || []
      ).filter(record => record && typeof record === 'object' && record._id);

      const alreadyReturnedBaseJack = returnedRecords.reduce(
        (total, record) => total + (Number(record.basejackno) || 0),
        0
      );

      const alreadyReturnedLedger1_5ft = returnedRecords.reduce(
        (total, record) => total + (Number(record.ledger1_5ftno) || 0),
        0
      );

      if (newStockValues.basejackno < alreadyReturnedBaseJack) {
        throw new Error(
          `Base Jack cannot be reduced below ${alreadyReturnedBaseJack}, as that quantity has already been returned.`
        );
      }

      if (newStockValues.ledger1_5ftno < alreadyReturnedLedger1_5ft) {
        throw new Error(
          `Ledger 1.5ft cannot be reduced below ${alreadyReturnedLedger1_5ft}, as that quantity has already been returned.`
        );
      }


      // =========================================
      // INVENTORY DIFFERENCE ADJUSTMENT
      // =========================================

      const inventoryMapping = [
        { name: 'Cuplock 10ft', field: 'cuplock10ftno' },
        { name: 'Cuplock 5ft', field: 'cuplock5ftno' },
        { name: 'Cuplock 8ft', field: 'cuplock8ftno' },
        { name: 'Ledger 5ft', field: 'ledger5ftno' },
        { name: 'Ledger 3ft', field: 'ledger3ftno' },
        { name: 'Ledger 6.5ft', field: 'ledger6ft5inchno' },
        { name: 'Pin', field: 'pinscaffoldingno' },
        { name: 'Wheel', field: 'wheelscaffolding' },
        { name: 'Woodern Chali', field: 'woodernchaliscaffolding' },
        { name: 'Steel Chali', field: 'steelchalscaffolding' },

        // NEW INVENTORY ITEMS

        { name: 'Base Jack', field: 'basejackno' },
        { name: 'Ledger 1.5ft', field: 'ledger1_5ftno' }
      ];

      for (const stockItem of inventoryMapping) {

        const oldQuantity =
          Number(existing[stockItem.field]) || 0;

        const newQuantity =
          newStockValues[stockItem.field];

        // Positive difference means stock is returned.
        // Negative difference means additional stock is issued.

        const stockDifference = oldQuantity - newQuantity;

        if (stockDifference === 0) {
          continue;
        }

        const product = await productModel.findOne({
          itemName: stockItem.name
        }).session(session);

        if (!product) {
          throw new Error(
            `Inventory item not found: ${stockItem.name}`
          );
        }

        const currentStock =
          Number(product.workingQuantity) || 0;

        const updatedStock = currentStock + stockDifference;

        if (updatedStock < 0) {
          throw new Error(
            `Insufficient stock for ${stockItem.name}. Available: ${currentStock}, additional required: ${Math.abs(stockDifference)}`
          );
        }

        product.workingQuantity = updatedStock;

        await product.save({ session });

        console.log(
          `Stock updated: ${stockItem.name}`,
          {
            oldQuantity,
            newQuantity,
            stockDifference,
            updatedStock
          }
        );
      }


      // =========================================
      // UPDATE SCAFFOLDING DETAILS
      // =========================================

      const datetimeValue = getValue('datetimee[]');

      let scaffoldingDate = existing.Dateandtimescaffolding;

      if (datetimeValue) {
        scaffoldingDate = new Date(datetimeValue + 'Z');

        if (Number.isNaN(scaffoldingDate.getTime())) {
          throw new Error('Invalid scaffolding date.');
        }
      }

      const updateData = {

        Dateandtimescaffolding: scaffoldingDate,

        lengthoutscaffolding: getNumber(
          getValue('length[]'),
          'Length'
        ),

        heightoutscaffolding: getNumber(
          getValue('height[]'),
          'Height'
        ),

        quantityscaffolding: getNumber(
          getValue('quantityscaffolding[]'),
          'Scaffolding quantity'
        ),

        breadthscaffolding: getNumber(
          getValue('breadthscaffolding[]'),
          'Breadth'
        ),

        rentmultipledayscaffolding: getNumber(
          getValue('ratemultipledayscaffolding[]'),
          'Rate multiple days'
        ),

        numberofdayscaffolding: getNumber(
          getValue('numberofdaysscaffolding[]'),
          'Number of days'
        ),

        rateafterdayscaffolding: getNumber(
          getValue('Rentafterdaysscaffolding[]'),
          'Rate after days'
        ),

        // ALL SCAFFOLDING ITEM QUANTITIES

        ...newStockValues,

        // LABOUR AND TRANSPORT

        labourfitting: getValue('Labourup[]') || '',

        labourremoving: getValue('Labourdown[]') || '',

        transportgoing: getValue('Transportup[]') || '',

        transportcoming: getValue('Transportdown[]') || ''

      };

      Object.assign(existing, updateData);

      await existing.save({ session });

      console.log('Scaffolding updated successfully:', receiptId);

    });

    res.redirect(`/correctscaffolding/${receiptId}?saved=1`);

  } catch (error) {

    console.error('Error updating scaffolding:', error);

    res.status(500).send(
      `Error updating scaffolding: ${error.message}`
    );

  } finally {

    await session.endSession();

  }

});




router.post('/savescaffolding/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    const datetimescaffolding = ensureArray(req.body['datetimee[]']);
    const lengthscaffolding = ensureArray(req.body['length[]']);
    const heightscaffolding = ensureArray(req.body['height[]']);
    const breadthscaffolding = ensureArray(req.body['breadthscaffolding[]']);
    const quantityscaffolding = ensureArray(req.body['quantityscaffolding[]']);
    const multipledaysscaffolding = ensureArray(req.body['ratemultipledayscaffolding[]']);
    const noofdaysscaffolding = ensureArray(req.body['numberofdaysscaffolding[]']);
    const rateafterdaysscaffolding = ensureArray(req.body['Rentafterdaysscaffolding[]']);

    const labourupsscaffolding = ensureArray(req.body['Labourup[]']);
    const labourdownsscaffolding = ensureArray(req.body['Labourdown[]']);
    const transportdownsscaffolding = ensureArray(req.body['Transportdown[]']);
    const transportupsscaffolding = ensureArray(req.body['Transportup[]']);

    // EXISTING SCAFFOLDING ITEMS
    const cuplock10ftoutscaffolding = ensureArray(req.body['Cuplock10ftscaffolding[]']);
    const cuplock5ftoutscaffolding = ensureArray(req.body['Cuplock5ftscaffolding[]']);
    const ledger5ftoutscaffolding = ensureArray(req.body['ledger5ftscaffolding[]']);
    const ledger3ftoutscaffolding = ensureArray(req.body['ledger3ftscaffolding[]']);
    const pinoutscaffolding = ensureArray(req.body['pinscaffolding[]']);
    const cuplock8ftoutscaffolding = ensureArray(req.body['Cuplock8ftscaffolding[]']);
    const ledger6ft5inchftoutscaffolding = ensureArray(req.body['ledger6.5ftscaffolding[]']);
    const wheelscaffolding = ensureArray(req.body['wheelscaffolding[]']);
    const Woodernchali = ensureArray(req.body['Woodernchali[]']);
    const Steelchali = ensureArray(req.body['Steelchali[]']);

    // NEW SCAFFOLDING ITEMS
    const basejackoutscaffolding = ensureArray(req.body['Basejackscaffolding[]']);
    const ledger1_5ftoutscaffolding = ensureArray(req.body['ledger1.5ftscaffolding[]']);

    if (!lengthscaffolding.length ||
        String(lengthscaffolding[0] || '').trim() === '' ||
        String(heightscaffolding[0] || '').trim() === '') {
      return res.status(400).send('Please enter scaffolding length and height.');
    }

    const receiptt = await ttreceipt.findById(receiptId);

    if (!receiptt) {
      return res.status(404).send('Receipt not found.');
    }

    // =========================================
    // PROCESS EACH SCAFFOLDING ROW
    // =========================================

    for (let i = 0; i < lengthscaffolding.length; i++) {

      if (
        String(lengthscaffolding[i] || '').trim() === '' ||
        String(heightscaffolding[i] || '').trim() === ''
      ) {
        continue;
      }

      const number = value => Math.max(0, Number(value) || 0);

      const cuplock10 = number(cuplock10ftoutscaffolding[i]);
      const cuplock5 = number(cuplock5ftoutscaffolding[i]);
      const cuplock8 = number(cuplock8ftoutscaffolding[i]);

      const ledger5 = number(ledger5ftoutscaffolding[i]);
      const ledger3 = number(ledger3ftoutscaffolding[i]);
      const ledger6_5 = number(ledger6ft5inchftoutscaffolding[i]);

      const pin = number(pinoutscaffolding[i]);
      const wheel = number(wheelscaffolding[i]);

      const woodenChali = number(Woodernchali[i]);
      const steelChali = number(Steelchali[i]);

      // NEW ITEMS
      const baseJack = number(basejackoutscaffolding[i]);
      const ledger1_5 = number(ledger1_5ftoutscaffolding[i]);

      // =========================================
      // DATE AND TIME
      // =========================================

      const datetimeString = String(datetimescaffolding[i] || '').trim()
        ? datetimescaffolding[i] + 'Z'
        : new Date().toISOString();

      // =========================================
      // SAVE SCAFFOLDING OUT RECORD
      // =========================================

      const newscaffolding = await scaffoldingout.create({

        Dateandtimescaffolding: datetimeString,

        lengthoutscaffolding: lengthscaffolding[i],
        heightoutscaffolding: heightscaffolding[i],
        quantityscaffolding: quantityscaffolding[i],
        breadthscaffolding: breadthscaffolding[i],

        rentmultipledayscaffolding: multipledaysscaffolding[i],
        numberofdayscaffolding: noofdaysscaffolding[i],
        rateafterdayscaffolding: rateafterdaysscaffolding[i],

        // EXISTING ITEMS
        cuplock10ftno: cuplock10,
        cuplock5ftno: cuplock5,
        cuplock8ftno: cuplock8,

        ledger5ftno: ledger5,
        ledger3ftno: ledger3,
        ledger6ft5inchno: ledger6_5,

        pinscaffoldingno: pin,

        wheelscaffolding: wheel,
        woodernchaliscaffolding: woodenChali,
        steelchalscaffolding: steelChali,

        // NEW ITEMS
        basejackno: baseJack,
        ledger1_5ftno: ledger1_5,

        // LABOUR AND TRANSPORT
        labourfitting: labourupsscaffolding[i],
        labourremoving: labourdownsscaffolding[i],
        transportgoing: transportupsscaffolding[i],
        transportcoming: transportdownsscaffolding[i]

      });

      // =========================================
      // DEDUCT INVENTORY
      // =========================================

      const stockItems = [
        { name: 'Cuplock 10ft', quantity: cuplock10 },
        { name: 'Cuplock 5ft', quantity: cuplock5 },
        { name: 'Cuplock 8ft', quantity: cuplock8 },
        { name: 'Ledger 5ft', quantity: ledger5 },
        { name: 'Ledger 3ft', quantity: ledger3 },
        { name: 'Ledger 6.5ft', quantity: ledger6_5 },
        { name: 'Pin', quantity: pin },
        { name: 'Wheel', quantity: wheel },
        { name: 'Woodern Chali', quantity: woodenChali },
        { name: 'Steel Chali', quantity: steelChali },

        // NEW ITEMS
        { name: 'Base Jack', quantity: baseJack },
        { name: 'Ledger 1.5ft', quantity: ledger1_5 }
      ];

      for (const stockItem of stockItems) {

        if (stockItem.quantity <= 0) continue;

        const product = await productModel.findOne({
          itemName: stockItem.name
        });

        if (!product) {
          throw new Error(
            `Inventory product not found: ${stockItem.name}`
          );
        }

        product.workingQuantity =
          (Number(product.workingQuantity) || 0) - stockItem.quantity;

        await product.save();
      }

      // =========================================
      // LINK SCAFFOLDING TO RECEIPT
      // =========================================

      receiptt.scaffoldingitemreceipt.push(newscaffolding._id);

      await receiptt.save();

      console.log('Scaffolding saved:', newscaffolding._id);
    }

    console.log('Scaffolding issue completed successfully.');

    res.redirect(`/return/${receiptId}`);

  } catch (error) {
    console.error('Error saving scaffolding:', error);
    res.status(500).send('Error saving scaffolding: ' + error.message);
  }
});



router.post('/savefarma/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    const updateData = {
      nutboltfarma : req.body.nutboltfarma,  
      keyfarma :   req.body.keyfarma, 
    };
        const updatedProduct = await ttreceipt.findByIdAndUpdate(
          receiptId,
            updateData,
            { new: true } 
        );
        
        if (!updatedProduct) {
            return res.status(404).send('Product not found');
        }
        
      
    const datetimefarma = ensureArray(req.body['datetimefarma[]']);
    const length1farma = ensureArray(req.body['length1[]']);
    const length2farma = ensureArray(req.body['length2[]']);
    const quantityfarma = ensureArray(req.body['quantityfarma[]']);
    const ratefarma = ensureArray(req.body['ratefarma[]']);
    
    console.log(datetimefarma);

    const heightfarmaa = ensureArray(req.body['heightfarma[]']);
    
    console.log(heightfarmaa);

    const farmaplate9inch = ensureArray(req.body['farmaplate9inch[]']);
    const farmaplate12inch = ensureArray(req.body['farmaplate12inch[]']);
    const farmaplate15inch = ensureArray(req.body['farmaplate15inch[]']);
    const farmaplate18inch = ensureArray(req.body['farmaplate18inch[]']);
    const farmaplate21inch = ensureArray(req.body['farmaplate21inch[]']);
    const farmaplate24inch = ensureArray(req.body['farmaplate24inch[]']);
    const farmaplate27inch = ensureArray(req.body['farmaplate27inch[]']);

    console.log(length1farma.length);
    console.log(length2farma.length );
    console.log(length1farma);
    console.log(length2farma );
    console.log('farmaplate');
    
    if((length1farma.every(value => typeof value === 'string' && value.trim() !== '') &&
    length2farma.every(value => typeof value === 'string' && value.trim() !== '')))
    {
    
      for (let i = 0; i < datetimefarma.length; i++) 
      {
    
    const newfarmaout = await farmaout.create({
    
      Dateandtimefarma: datetimefarma[i]+ 'Z',
        length1farma: length1farma[i],
        length2farma: length2farma[i],
        heightfarma: heightfarmaa[i],
        plate9inchfarma: farmaplate9inch[i],
        plate12inchfarma:farmaplate12inch[i],
        plate15inchfarma:farmaplate15inch[i],
        plate18inchfarma:farmaplate18inch[i],
        plate21inchfarma:farmaplate21inch[i],
        plate24inchfarma: farmaplate24inch[i],
        plate27inchfarma:farmaplate27inch[i],
        rentpersetfarma:ratefarma[i],
        noofsetsfarma:quantityfarma[i],
      });
    
    
    
    let heightfinall;
    
    
    if (heightfarmaa[i] == 'Height 5ft'){
      heightfinall = 3;
    }
    else if (heightfarmaa[i] == 'Height 6ft'){
      heightfinall = 4;
    }
    else if (heightfarmaa[i] == 'Height 9ft'){
      heightfinall = 5;
    }
    else if (heightfarmaa[i] == 'Height 10ft'){
      heightfinall = 6;
    }
    
      const farma9inchquantity = await productModel.findOne({
        itemName: 'Farma Plate 9"',     
        itemCategory : heightfinall,
      });
    
    
      farma9inchquantity.workingQuantity = farma9inchquantity.workingQuantity-farmaplate9inch[i];
      await farma9inchquantity.save();
    
      const farma12inchquantity = await productModel.findOne({
        itemName: 'Farma Plate 12"',     
        itemCategory:heightfinall,
      });
      console.log(farma12inchquantity);
      farma12inchquantity.workingQuantity = farma12inchquantity.workingQuantity-farmaplate12inch[i];
      await farma12inchquantity.save();
    
      const farma15inchquantity = await productModel.findOne({
        itemName: 'Farma Plate 15"',     
        itemCategory:heightfinall,
      });
      farma15inchquantity.workingQuantity = farma15inchquantity.workingQuantity-farmaplate15inch[i];
      await farma15inchquantity.save();
    
      const farma18inchquantity = await productModel.findOne({
        itemName: 'Farma Plate 18"',     
        itemCategory:heightfinall,
      });
      farma18inchquantity.workingQuantity = farma18inchquantity.workingQuantity-farmaplate18inch[i];
      await farma18inchquantity.save();
    
      const farma21inchquantity = await productModel.findOne({
        itemName: 'Farma Plate 21"',     
        itemCategory:heightfinall,
      });
      farma21inchquantity.workingQuantity = farma21inchquantity.workingQuantity-farmaplate21inch[i];
      await farma21inchquantity.save();
    
      const farma24inchquantity = await productModel.findOne({
        itemName: 'Farma Plate 24"',     
        itemCategory:heightfinall,
      });
      farma24inchquantity.workingQuantity = farma24inchquantity.workingQuantity-farmaplate24inch[i];
      await farma24inchquantity.save();
    
      const farma27inchquantity = await productModel.findOne({
        itemName: 'Farma Plate 27"',     
        itemCategory:heightfinall,
      });
      farma27inchquantity.workingQuantity = farma27inchquantity.workingQuantity-farmaplate27inch[i];
      await farma27inchquantity.save();

    const receiptt = await ttreceipt.findOne({ _id: receiptId });    
  receiptt.farmaitemreceipt.push(newfarmaout.id);  
  await receiptt.save();

  



    }

    res.redirect(`/return/${receiptId}`);

  }    
   
  


  
   

    

  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});








router.get('/itemname/:itemname', async (req, res) => {
  try {
    const searchText = req.params.itemname;
    const regex = new RegExp(`${searchText}`, 'i');
    const items = await productModel.find({ itemName: { $regex: regex } });

    if (items.length > 0) {
      res.json(items);
    } else {
      console.log("No items found");
      res.status(404).json({ error: "No items found" });
    }
  } catch (error) {
    console.error("Error fetching data:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
});







router.post('/moneytransaction/:moneytransaction', isLoggedIn , async (req, res) => {
  try {
    const receiptId = req.params.moneytransaction;

    const  user = await userModel.findOne({username : req.session.passport.user})
    // Validate incoming data
    
    console.log(req.body.datetimee);
    const dateTime = new Date(req.body.datetimee);
    console.log(dateTime);

    // Find the receipt first, so a wrong id never leaves a stray money entry behind
    const receiptt = await ttreceipt.findById(receiptId);

    if (!receiptt) {
      return res.status(404).json({ success: false, message: 'Receipt not found' });
    }

    // Money on a rental receipt is Rent, the same as receipt advances and receipt clearing
    const moneyin = await moneyinandout.create({
      inandout: req.body.itemCategory,
      amount: req.body.amounttr,
      Dateandtimeinandout: req.body.datetimee +  'Z',
      modeofpayment : req.body.modeofpayment,
      comment: req.body.comment,
      transactionType: 'Rent',
      receipt: receiptt._id,
    });

    receiptt.moneyreceipt.push(moneyin._id);
    await receiptt.save();
    try {
      const datetime = moment.utc().toDate(); 
      const daybookEntry = await Daybook.create({
    
        daybookinandout: 'New Cash credited ' + receiptt.receiptChallannumber + ' for Amount of Rs ' + req.body.amounttr + ' ( ' + req.body.comment + ' ) ' ,
        Dateandtimedaybook: datetime,
        maker: user.username,
    
      });
      console.log('Daybook entry created:', daybookEntry);
    } catch (error) {
      console.error('Error creating daybook entry:', error);
    }
    res.redirect(`/addmoney/${receiptId}`);
  } catch (error) {
    console.error('Error creating money transaction:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
});


router.post('/addtransactiondashboard', isLoggedIn, async (req, res) => {
  try {
    const {
      datetimee,
      itemCategory,
      amounttr,
      comment,
      modeofpayment,
      transactionType
    } = req.body;

    // Validate before saving; bounce back to the dashboard with a message if anything is off
    const inandout = itemCategory === '1' ? 1 : itemCategory === '0' ? 0 : null;
    const amount = parseFloat(amounttr);
    const when = moment.utc(datetimee, 'YYYY-MM-DDTHH:mm', true);
    const allowedTypes = ['Rent', 'Business Sale', 'Staff & Labour Payments', 'Material Buy', 'Other'];
    const allowedModes = ['cash', 'paytm', 'pending'];

    // The Quick Entry card saves in the background and asks for JSON
    const wantsJson = (req.get('Accept') || '').includes('application/json');

    if (inandout === null || !Number.isFinite(amount) || amount <= 0 || !when.isValid()) {
      if (wantsJson) return res.status(400).json({ ok: false, error: 'Please check the amount and date.' });
      return res.redirect('/ttdashboard?txn=invalid');
    }

    const moneyin = await moneyinandout.create({
      inandout,
      amount: Math.round(amount * 100) / 100,
      Dateandtimeinandout: when.toDate(),
      comment: String(comment || '').trim().slice(0, 200),
      modeofpayment: allowedModes.includes(modeofpayment) ? modeofpayment : 'cash',
      transactionType: allowedTypes.includes(transactionType) ? transactionType : 'Other'
    });

    console.log('Transaction created:', { id: moneyin._id, by: req.user && req.user.username });

    // Remember what this session added so it can be undone for a short while
    const recent = (req.session.recentTxns || []).filter(t => Date.now() - t.at < 15 * 60 * 1000);
    recent.push({ id: String(moneyin._id), at: Date.now() });
    req.session.recentTxns = recent.slice(-50);

    if (wantsJson) {
      return res.json({
        ok: true,
        entry: {
          id: String(moneyin._id),
          inandout: moneyin.inandout,
          amount: moneyin.amount,
          date: moneyin.Dateandtimeinandout,
          comment: moneyin.comment,
          mode: moneyin.modeofpayment,
          type: moneyin.transactionType
        }
      });
    }
    res.redirect('/ttdashboard?txn=added');

  } catch (error) {
    console.error('Error creating money transaction:', error);
    if ((req.get('Accept') || '').includes('application/json')) {
      return res.status(500).json({ ok: false, error: 'Couldn’t save right now. Please try again.' });
    }
    res.redirect('/ttdashboard?txn=error');
  }
});

// Undo for the Quick Entry card: only entries this session added in the last 15 minutes
router.post('/api/money/:id/undo', isLoggedIn, async (req, res) => {
  try {
    const id = String(req.params.id);
    const recent = (req.session.recentTxns || []).filter(t => Date.now() - t.at < 15 * 60 * 1000);
    if (!recent.some(t => t.id === id)) {
      return res.status(403).json({ ok: false, error: 'This entry can no longer be undone here.' });
    }
    await moneyinandout.findByIdAndDelete(id);
    req.session.recentTxns = recent.filter(t => t.id !== id);
    console.log('Transaction undone:', { id, by: req.user && req.user.username });
    res.json({ ok: true });
  } catch (error) {
    console.error('Error undoing money transaction:', error);
    res.status(500).json({ ok: false, error: 'Couldn’t undo right now.' });
  }
});






  
  router.post('/updateadditionalcharges/:id', async (req, res) => {
 
    try {
      console.log(req.body);
      const receiptId = req.params.id; 
      
      const Additionalchargesnames = ensureArray(req.body['Additionalchargesname[]']);
      const AdditionalchargesAmounts = ensureArray(req.body['AdditionalchargesAmount[]']);   
  
      const receiptt = await ttreceipt.findById(receiptId); // Fetch the receipt document
      
      if (receiptt && Additionalchargesnames && AdditionalchargesAmounts) {
        for (let i = 0; i < Additionalchargesnames.length; i++) {
          const currentAdditionalchargesname = Additionalchargesnames[i];
          const currentAdditionalchargesAmount = AdditionalchargesAmounts[i];
  
          try {
            const product = await additionalcharge.create({
              additionalchargesName: currentAdditionalchargesname,
              additionalchargesCost: currentAdditionalchargesAmount,
              recieptt: receiptId,
            });
            
            receiptt.additionalcharges.push(product._id); // Push the additional charge ID
            await receiptt.save(); // Save the changes to the receipt
          } catch (error) {
            console.error(`Error saving data for ${currentAdditionalchargesname}:`, error);
          }
        
        }
      } else {
        console.error('Invalid request or missing data');
        res.status(400).send('Bad Request');
      }
      res.redirect(`/editadditionalcharges/${receiptt.id}`);
    } catch (error) {
      console.error('Error processing additional charges:', error);
      res.status(500).send('Internal Server Error');
    }
      });

      

router.post('/update-material-settlement/:id', async (req, res) => {

    try {

        const { id } = req.params;

        let {
            materialReceived,
            materialSettlementAmount,
            materialSettlementType,
            materialSettlementComment
        } = req.body;

        // Validate receipt ID
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                error: 'Invalid receipt ID'
            });
        }

        // Validate settlement type
        if (!['pay', 'return', 'settled'].includes(materialSettlementType)) {
            return res.status(400).json({
                error: 'Invalid settlement type'
            });
        }

        // Validate amount
        let amount = Number(materialSettlementAmount);

        if (!Number.isFinite(amount) || amount < 0) {
            return res.status(400).json({
                error: 'Invalid settlement amount'
            });
        }

        // Fully settled means no outstanding balance
        if (materialSettlementType === 'settled') {
            amount = 0;
        }

        console.log('Updating material settlement:', {
            id,
            materialReceived,
            amount,
            materialSettlementType,
            materialSettlementComment
        });

        const updatedReceipt = await ttreceipt.findByIdAndUpdate(
            id,
            {
                $set: {

                    materialReceived: materialReceived === true,

                    materialSettlementAmount: amount,

                    materialSettlementType: materialSettlementType,

                    materialSettlementComment:
                        String(materialSettlementComment || '').trim()

                }
            },
            {
                new: true,
                runValidators: true
            }
        );

        if (!updatedReceipt) {
            return res.status(404).json({
                error: 'Receipt not found'
            });
        }

        console.log('Material settlement updated successfully:', {
            id: updatedReceipt._id,
            materialReceived: updatedReceipt.materialReceived,
            amount: updatedReceipt.materialSettlementAmount,
            type: updatedReceipt.materialSettlementType
        });

        return res.json({

            success: true,

            materialReceived: updatedReceipt.materialReceived,

            materialSettlementAmount:
                updatedReceipt.materialSettlementAmount,

            materialSettlementType:
                updatedReceipt.materialSettlementType,

            materialSettlementComment:
                updatedReceipt.materialSettlementComment

        });

    } catch (error) {

        console.error('Material Settlement Update Error:', error);

        return res.status(500).json({
            error: 'Failed to update material settlement'
        });

    }

});









router.get('/scaffolding', (req, res) => {
  res.render('scaffolding');
});

router.get('/ttproductbuy', (req, res) => {
  // Render the 'receiptfinal1' view
  res.render('buyitemtt');
});




















 router.post('/savedata/:id', async function(req, res) {
  try {
console.log(req.body);
    const items = ensureArray(req.body['item[]']);
    const quantities = ensureArray(req.body['quantity[]']);
    const datetimes = ensureArray(req.body['datetime[]']);
    const rents = ensureArray(req.body['rent[]']);
    const receiptId = req.params.id;
    if (items.length === quantities.length && quantities.length === datetimes.length && datetimes.length === rents.length) {
      for (let i = 0; i < items.length; i++) {
        const itemWithStock = items[i];
        
        // Extract only the item name using a regular expression
        const itemName = itemWithStock.replace(/\s*\(\d+\sin\sstock\)/i, '');

        const quantity = parseInt(quantities[i]);
        const datetimeString = datetimes[i];

        // Parse the datetimeString using moment.js and convert to UTC
        const datetime = moment.utc(datetimeString).toDate();

        try {
          const product = await generalout.create({
            itemoutname: itemName,
            Quantity: quantity,
            Dateandtime: datetime,
            rent: parseFloat(rents[i]),
          });
          
          const existingClient = await productModel.findOne({
            itemName: itemName,
          });
          
          if (existingClient) {
            existingClient.workingQuantity = existingClient.workingQuantity - quantity;
            await existingClient.save();
          

            console.log('workingQuantity updated successfully');
          } 
          else {
            console.log('Client not found in the database');
          }
          

          const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
          
          
          receiptEdit.generalitemreceipt.push(product.id);  
          await receiptEdit.save();
           
          console.log('done');


          console.log(`Data for ${itemName} saved successfully`);
        } catch (error) {
          console.error(`Error saving data for ${itemName}:`, error);
        }
      }
      console.log(receiptId)
      res.redirect(`/return/${receiptId}`);

    } else {
      console.error('Mismatched array lengths in the input data.');
      res.status(400).send('Invalid input data');
    }
  }
  
  
  
  catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.post('/receiptfinal', async function(req, res) {
  try {

    console.log(req.body);

    const items = ensureArray(req.body['item[]']);
    const quantities = ensureArray(req.body['quantity[]']);
    const datetimes = ensureArray(req.body['datetime[]']);
    const rents = ensureArray(req.body['rent[]']);

    if (items.length === quantities.length && quantities.length === datetimes.length && datetimes.length === rents.length) {
      for (let i = 0; i < items.length; i++) {
        const itemWithStock = items[i];
        
        // Extract only the item name using a regular expression
        const itemName = itemWithStock.replace(/\s*\(\d+\sin\sstock\)/i, '');

        const quantity = parseInt(quantities[i]);
        const datetimeString = datetimes[i];

        // Parse the datetimeString using moment.js and convert to UTC
        const datetime = moment.utc(datetimeString).toDate();

        try {
          const product = await generalout.create({
            itemoutname: itemName,
            Quantity: quantity,
            Dateandtime: datetime,
            rent: parseFloat(rents[i]),
          });
          
          const existingClient = await productModel.findOne({
            itemName: itemName,
          });
          
          if (existingClient) {
            existingClient.workingQuantity = existingClient.workingQuantity - quantity;
          
            // Save the updated document to the database
            await existingClient.save();
          
            console.log('workingQuantity updated successfully');
          } else {
            console.log('Client not found in the database');
          }
          


          console.log(`Data for ${itemName} saved successfully`);
        } catch (error) {
          console.error(`Error saving data for ${itemName}:`, error);
        }
      }

      res.status(200).send('Form data saved successfully');
    } else {
      console.error('Mismatched array lengths in the input data.');
      res.status(400).send('Invalid input data');
    }
  }
  
  
  
  catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



function ensureArray(value) {
  return Array.isArray(value) ? value : [value];
}




router.get('/generaloutall', async (req, res) => {
  const allproducts = await generalout.find();
  res.send({ allproducts });
 });

























 router.get('/navbar', isLoggedIn, async (req, res, next) => {
  try {
    const user = await userModel.findOne({ username: req.session.passport.user });
    res.render('nav bar/navbar', { user });
  } catch (error) {
    console.error('Error fetching user:', error);
    next(error);
  }
});













  router.get('/edit/:id', async (req, res) => {
    try {
      const userId = req.params.id;
  
      // Use the correct field to query for the existing product
      const productEdit = await productModel.findOne({ _id: userId });
  
      if (productEdit) {
        res.render('productedit', { productEdit }); // Pass the product information as an object
      } else {
        // Handle the case where the product with the given ID is not found
        res.status(404).send('Product not found');
      }
    } catch (error) {
      // Handle any potential errors (e.g., database errors)
      console.error(error);
      res.status(500).send('Internal Server Error');
    }
  });



  router.get('/editdatereceipt/:id', async (req, res) => {
    try {
      const userId = req.params.id;
  
      // Use the correct field to query for the existing product
      const productEdit = await ttreceipt.findOne({ _id: userId });



  
      if (productEdit) {
        res.render('productdateedit', { productEdit }); 
      } else {
        // Handle the case where the product with the given ID is not found
        res.status(404).send('Product not found');
      }
    } catch (error) {
      // Handle any potential errors (e.g., database errors)
      console.error(error);
      res.status(500).send('Internal Server Error');
    }
  });

  

  // Close (clear) a receipt: record the final payment and return whatever is still out.
  // Safe to press twice: only the request that actually flips the receipt to cleared does any work.
  router.post('/clearorder/:id', isLoggedIn, async (req, res) => {
    try {
      const receiptId = req.params.id;
      if (!/^[a-f\d]{24}$/i.test(String(receiptId))) return res.status(404).send('Receipt not found');

      // Atomic claim: a double click, a resent form or a second tab finds it already cleared
      const productEdit = await ttreceipt.findOneAndUpdate(
        { _id: receiptId, final: { $ne: 1 } },
        { $set: { final: 1 } },
        { new: true }
      ).populate('receiptclientname');

      if (!productEdit) {
        const exists = await ttreceipt.exists({ _id: receiptId });
        if (!exists) return res.status(404).send('Receipt not found');
        res.locals.skipDaybook = true;   // already cleared: nothing changed
        return res.redirect('/ttreceiptall');
      }

      const clientName = productEdit.receiptclientname ? productEdit.receiptclientname.clientName : '';
      const clearedAt = req.body.datetimeclear ? req.body.datetimeclear + 'Z' : new Date();

      const moneyin = await moneyinandout.create({
        inandout: req.body.moneydeborcre,
        amount: req.body.Finalamount,
        receipt: receiptId,
        Dateandtimeinandout: clearedAt,
        modeofpayment: req.body.modeofpayment,
        transactionType: 'Rent',
        comment: 'recipt clear ' + productEdit.receiptChallannumber + ' ' + clientName,
      });
      await ttreceipt.updateOne({ _id: receiptId }, { $push: { moneyreceipt: moneyin._id } });

      const io = req.app.get('io');
      if (io) {
        io.emit('receiptCleared', {
          receiptId: productEdit.receiptChallannumber,
          clientName,
          amount: req.body.Finalamount,
          time: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
        });
      }

      // "Return all" box on the bill: bring back what is still out on each general item
      if (req.body.addinitem) {
        for (const generalid of productEdit.generalitemreceipt || []) {
          try {
            const generalin = await generalout.findOne({ _id: generalid });
            if (!generalin) continue;

            const returned = await returnitem.find({ _id: { $in: generalin.onngoing || [] } }).select('quantity').lean();
            const alreadyBack = returned.reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);
            const stillOut = (Number(generalin.Quantity) || 0) - alreadyBack;

            // Nothing left out on this item (or over-returned): no return entry needed
            if (!(stillOut > 0)) continue;

            const returnData = await returnitem.create({
              Itemname: generalin.itemoutname,
              comment: 'account clear ',
              quantity: stillOut,
              returndateActual: clearedAt,
              returndateAt: clearedAt,
              ongoing: generalid,
              receipt: receiptId,
            });

            await productModel.updateOne({ itemName: generalin.itemoutname }, { $inc: { workingQuantity: stillOut } });
            await ttreceipt.updateOne({ _id: receiptId }, { $push: { generalinreceipt: returnData._id } });
            await generalout.updateOne({ _id: generalid }, { $push: { onngoing: returnData._id } });
          } catch (error) {
            console.error('Clear: could not return general item ' + generalid, error);
          }
        }
      }

      res.redirect('/ttreceiptall');
    } catch (error) {
      console.error(error);
      res.status(500).send('Internal Server Error');
    }
  });
  


router.get("/newquotation", async (req, res) => {

    

    const lastQuotation = await Quotation.findOne().sort({ _id: -1 });

    let quotationNo = "TTQ-00001";

    if (lastQuotation) {
        const lastNumber = parseInt(lastQuotation.quotationNo.replace("TTQ-", ""));
        quotationNo = "TTQ-" + String(lastNumber + 1).padStart(5, "0");
    }

    const todayDate = new Date();

const today = todayDate.toISOString().split("T")[0];

const validTillDate = new Date(todayDate);
validTillDate.setDate(validTillDate.getDate() + 15);

const validTill = validTillDate.toISOString().split("T")[0];

    res.render("newquotation", {
        quotationNo,
    today,
    validTill
    });

});


  router.post('/client/:id/update', async (req, res) => {
    try {

        await Sale.findByIdAndUpdate(
            req.params.id,
            {
                name: req.body.name,
                phone: req.body.phone,
                address: req.body.address,
                gstNumber: req.body.gstNumber
            }
        );

        res.json({ success: true });

    } catch (err) {
        console.error(err);
        res.json({ success: false });
    }
});





  router.get('/undoclear/:id', async (req, res) => {
    try {
      const userId = req.params.id;
      const productEdit = await ttreceipt.findOne({ _id: userId });
  
      if (productEdit) {
        productEdit.final = 0;
        await productEdit.save();
      }
  
      res.redirect('/ttreceiptall'); 
    } catch (error) {
      console.error('Error saving data:', error);
      res.status(500).send('Internal Server Error');
    }
  });
  

router.post('/toggleFlag/:id', async (req, res) => {
  const productId = req.params.id;
  const currentFlag = req.body.currentFlag;

  // Perform the logic to toggle the flag in your MongoDB model
  // Update the flag and get the updated document
  const updatedDocument = await ttreceipt.findByIdAndUpdate(productId, { flag: 1 - currentFlag }, { new: true });

  // Respond with the updated document
  res.json({ flag: updatedDocument.flag });
});







  router.get('/editclient/:id', async (req, res) => {
    try {
      const userId = req.params.id;
  
      // Use the correct field to query for the existing product
      const productEdit = await Client.findOne({ _id: userId });
  
      if (productEdit) {
        res.render('clientedit', { productEdit }); // Pass the product information as an object
      } else {
        // Handle the case where the product with the given ID is not found
        res.status(404).send('Product not found');
      }
    } catch (error) {
      // Handle any potential errors (e.g., database errors)
      console.error(error);
      res.status(500).send('Internal Server Error');
    }
  });


 router.get('/pdf-receipt/:id', async (req, res) => {
  try {
    console.log('--------');
    const receiptId = req.params.id;
    const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
   
    const receiptEdit = await ttreceipt
      .findOne({ _id: receiptId })
      .populate('receiptclientname')
      .populate('receiptclientsitename')
      .populate({
        path: 'scaffoldingitemreceipt',
        populate: {
          path: 'onngoing',
          model: 'returnitem', // Assuming the model name for returnitem
        },
      })
      .populate({
        path: 'generalitemreceipt',
        populate: {
          path: 'onngoing',
          model: 'returnitem', // Assuming the model name for returnitem
        },
      })
      .populate('moneyreceipt')
      .populate('generalinreceipt')
      .populate('farmaitemreceipt');
console.log('--------------------------------');
    await generatePDF(res, receiptEdit);
   
    
  } catch (error) {
    console.error('Error generating PDF:', error);
    res.status(500).send('Internal Server Error');
  }
});

async function generatePDF(res, receiptEdit) {
  try {
    const browser = await puppeteer.launch();
    const page = await browser.newPage();

    // Set the page size to A5
    await page.setContent('<html><body></body></html>');  // Set content to initialize the page
    await page.pdf({ format: 'A5' });

    // Add the style tag for the background image
    await page.addStyleTag({
      content: `
        .title {
         
          background-size: contain;
          background-repeat: no-repeat;
          height: 100px;
        }
      `,
    });

    // Use the PDF-specific EJS file for rendering content
    const content = await ejs.renderFile('views/pdf-receipt.ejs', { receiptEdit });

    await page.setContent(content, { waitUntil: 'domcontentloaded' });
    const pdfBuffer = await page.pdf();

    await browser.close();

    // Set response headers for inline PDF display
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename=pdf-receipt.pdf');
    res.send(pdfBuffer);
  } catch (error) {
    console.error('Error generating PDF:', error);
    res.status(500).send('Internal Server Error');
  }
}


const puppeteercore = require('puppeteer-core');
router.get('/pdf-receipt2', async (req, res) => {
  try {
   
    
    await generatePDdF(res);
  } catch (error) {
    console.error('Error generating PDF:', error);
    res.status(500).send('Internal Server Error');
  }
});

async function generatePDdF(res) {
  try {
    // Launch Puppeteer using default executable path
    const browser = await puppeteercore.launch();
    const page = await browser.newPage();

    // Set the page size to A5
    await page.setContent('<html><body></body></html>');  
    await page.pdf({ format: 'A5' });

    // Add the style tag for the background image
    await page.addStyleTag({
      content: `
        .title {
          background-size: contain;
          background-repeat: no-repeat;
          height: 100px;
        }
      `,
    });

    
    const content = await ejs.renderFile('views/pdf-receipt2.ejs', {/* receiptEdit data */}); // Adjust the path and provide receiptEdit data if needed

    await page.setContent(content, { waitUntil: 'domcontentloaded' });
    const pdfBuffer = await page.pdf();

    await browser.close();

    // Set response headers for inline PDF display
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename=pdf-receipt.pdf');
    res.send(pdfBuffer);
  } catch (error) {
    console.error('Error generating PDF:', error);
    res.status(500).send('Internal Server Error');
  }
}








  router.post('/edit/:id', async (req, res) => {
    const updateData = {
        itemName: req.body.itemName,
        rentPrice: req.body.rentprice,
        sellingPrice: req.body.sellingprice,
        totalQuantity: req.body.totalquantity,
        alertQuantity: req.body.alertquantity,
        buyingPrice: req.body.buyingprice,
        workingQuantity: req.body.WorkingQuantity,
        comment: req.body.Comment,
        itemCategory: req.body.itemCategory,
        supplier: req.body.supplier,
        useIn: req.body.usein,
    };

    const productId = req.params.id;

    try {
        const updatedProduct = await productModel.findByIdAndUpdate(
            productId,
            updateData,
            { new: true } 
        );

        if (!updatedProduct) {
            return res.status(404).send('Product not found');
        }

      
        res.redirect('/ttproductall');
    } catch (error) {
        console.error(error);
        res.status(500).send('Internal Server Error');
    }
});



router.post('/saveclient/:id', async (req, res) => {
  const updateData = {
    clientName: req.body.clientName,
    phone: req.body.phoneno,
    address: req.body.Address,
    Proffession: req.body.Proffession,
    comment: req.body.Comment,
    dontknow: req.body.dontknow,
      
  };

  const productId = req.params.id;

  try {
      const updatedProduct = await Client.findByIdAndUpdate(
          productId,
          updateData,
          { new: true } 
      );

      if (!updatedProduct) {
          return res.status(404).send('Product not found');
      }
      
    
      res.redirect( `/editclient/${productId}`);
  } catch (error) {
      console.error(error);
      res.status(500).send('Internal Server Error');
  }
});
router.post('/editdatereceipt/:id', async (req, res) => {
  const updateData = {
    receiptdate: req.body.receiptDate,     
  };

  const productId = req.params.id;

  try {
      const updatedProduct = await ttreceipt.findByIdAndUpdate(
          productId,
          updateData,
          { new: true } 
      );

      if (!updatedProduct) {
          return res.status(404).send('Product not found');
      }
      
    
      res.redirect( `/ttreceiptall`);
  } catch (error) {
      console.error(error);
      res.status(500).send('Internal Server Error');
  }
});



router.post('/Attachorderno/:id', async (req, res) => {
  const updateData = {
    Attachorderno : req.body.Attachorderno,     
  };

  const productId = req.params.id;

  try {
      // new: false gives the receipt as it was, so the old order no can be swapped in the advance notes
      const before = await ttreceipt.findByIdAndUpdate(
          productId,
          updateData,
          { new: false }
      );

      if (!before) {
          return res.status(404).send('Product not found');
      }
      try {
        await require('./advanceNote').updateAdvanceNotes(productId, before.Attachorderno, req.body.Attachorderno);
      } catch (e) { console.error('Advance notes not updated for order no change', e.message); }

      res.redirect( `/return/${productId}`);
  } catch (error) {
      console.error(error);
      res.status(500).send('Internal Server Error');
  }
});

router.get('/deleteitem/:id', async (req, res) => {
  try {
    const userId = req.params.id;
    const productEdit = await productModel.findOneAndDelete({ _id: userId });

    if (!productEdit) {
      return res.status(404).send('Product not found');
    }

    res.redirect('/ttproductall');
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/deletegeneral/:id', async (req, res) => {
  try {
    const userId = req.params.id;
    const productEdit = await generalout.findOneAndDelete({ _id: userId });

    if (!productEdit) {
      return res.status(404).send('Product not found');
    }

    res.redirect('/ttreceiptall');
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.get('/deletegeneralitem/:id', async (req, res) => {
  try {
    const userId = req.params.id;

    const productEdit = await returnitem.findByIdAndDelete(userId);

    if (!productEdit) {
      return res.status(404).send('Product not found or already deleted');
    }

    const a = productEdit.receipt;

    res.redirect(`/return/${a}`);
   
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.get('/deletefarmaitem/:id', async (req, res) => {
  try {
    const userId = req.params.id;

    const productEdit = await farmain.findByIdAndDelete(userId);

    if (!productEdit) {
      return res.status(404).send('Product not found or already deleted');
    }

    const a = productEdit.receipt;

    res.redirect(`/return/${a}`);
   
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


router.get('/deletescaffolding/:id', async (req, res) => {

  const session = await mongoose.startSession();

  try {
    const userId = req.params.id;

    await session.withTransaction(async () => {

      // =====================================
      // FIND SCAFFOLDING RECORD AND RETURNS
      // =====================================

      const productEdit = await scaffoldingout
        .findById(userId)
        .populate('returnscaffolding')
        .session(session);

      if (!productEdit) {
        const error = new Error('Product not found or already deleted');
        error.statusCode = 404;
        throw error;
      }

      const returnedRecords = (
        productEdit.returnscaffolding || []
      ).filter(Boolean);

      // Collect return record IDs
      const returnIds = returnedRecords.map(record =>
        record._id || record
      );

      // =====================================
      // INVENTORY MAPPING
      // =====================================

      const inventoryMapping = [
        {
          name: 'Cuplock 10ft',
          issuedField: 'cuplock10ftno',
          returnedField: 'cuplock10ftno'
        },
        {
          name: 'Cuplock 5ft',
          issuedField: 'cuplock5ftno',
          returnedField: 'cuplock5ftno'
        },
        {
          name: 'Cuplock 8ft',
          issuedField: 'cuplock8ftno',
          returnedField: 'cuplock8ftno'
        },
        {
          name: 'Ledger 5ft',
          issuedField: 'ledger5ftno',
          returnedField: 'ledger5ftno'
        },
        {
          name: 'Ledger 3ft',
          issuedField: 'ledger3ftno',
          returnedField: 'ledger3ftno'
        },
        {
          name: 'Ledger 6.5ft',
          issuedField: 'ledger6ft5inchno',
          returnedField: 'currentLedger6ft5in'
        },
        {
          name: 'Pin',
          issuedField: 'pinscaffoldingno',
          returnedField: 'pinscaffoldingno'
        },
        {
          name: 'Wheel',
          issuedField: 'wheelscaffolding',
          returnedField: 'wheelscaffolding'
        },
        {
          name: 'Woodern Chali',
          issuedField: 'woodernchaliscaffolding',
          returnedField: 'woodernchaliscaffolding'
        },
        {
          name: 'Steel Chali',
          issuedField: 'steelchalscaffolding',
          returnedField: 'steelchalscaffolding'
        },

        // NEW ITEMS
        {
          name: 'Base Jack',
          issuedField: 'basejackno',
          returnedField: 'basejackno'
        },
        {
          name: 'Ledger 1.5ft',
          issuedField: 'ledger1_5ftno',
          returnedField: 'ledger1_5ftno'
        }
      ];

      // =====================================
      // RESTORE ONLY OUTSTANDING STOCK
      // =====================================

      for (const item of inventoryMapping) {

        const issuedQuantity =
          Number(productEdit[item.issuedField]) || 0;

        const returnedQuantity = returnedRecords.reduce(
          (total, record) =>
            total + (Number(record[item.returnedField]) || 0),
          0
        );

        if (returnedQuantity > issuedQuantity) {
          throw new Error(
            `Returned quantity exceeds issued quantity for ${item.name}. Please check the return records before deleting.`
          );
        }

        // Already returned stock is in inventory.
        // Restore only the remaining quantity.
        const outstandingQuantity =
          issuedQuantity - returnedQuantity;

        if (outstandingQuantity <= 0) {
          continue;
        }

        const updatedProduct = await productModel.findOneAndUpdate(
          { itemName: item.name },
          {
            $inc: {
              workingQuantity: outstandingQuantity
            }
          },
          {
            new: true,
            session
          }
        );

        if (!updatedProduct) {
          throw new Error(
            `Inventory item not found: ${item.name}`
          );
        }

        console.log(
          `Restored ${outstandingQuantity} units of ${item.name}`
        );
      }

      // =====================================
      // REMOVE RECEIPT REFERENCE
      // =====================================

      await ttreceipt.updateMany(
        {
          scaffoldingitemreceipt: productEdit._id
        },
        {
          $pull: {
            scaffoldingitemreceipt: productEdit._id
          }
        },
        { session }
      );

      // =====================================
      // DELETE ASSOCIATED RETURN RECORDS
      // =====================================

      if (returnIds.length > 0) {

        await scaffoldingin.deleteMany(
          {
            _id: { $in: returnIds }
          },
          { session }
        );

      }

      // =====================================
      // DELETE SCAFFOLDING ISSUE RECORD
      // =====================================

      await scaffoldingout.deleteOne(
        { _id: productEdit._id },
        { session }
      );

    });

    console.log('Scaffolding deleted and inventory restored.');

    res.redirect('/ttreceiptall');

  } catch (error) {

    console.error('Scaffolding deletion error:', error);

    res.status(error.statusCode || 500).send(error.message);

  } finally {

    await session.endSession();

  }

});



router.get('/deletefarma/:id', async (req, res) => {
  try {
    const userId = req.params.id;

    const productEdit = await farmaout.findByIdAndDelete(userId);

    if (!productEdit) {
      return res.status(404).send('Product not found or already deleted');
    }

   

    res.redirect(`/ttreceiptall`);
   
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.get('/deletereceipt/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;
    const productEdit = await ttreceipt.findOneAndDelete({ _id: receiptId });

    if (!productEdit) {
      return res.status(404).send('Receipt not found');
    }

    // Delete associated money transactions
    const moneyReceiptIds = productEdit.moneyreceipt;
    if (moneyReceiptIds && moneyReceiptIds.length > 0) {
      for (const moneyReceiptId of moneyReceiptIds) {
        await moneyinandout.findOneAndDelete({ _id: moneyReceiptId });
      }
    }

    // Delete associated general transactions
    const generalReceiptIds = productEdit.generalinreceipt;
    if (generalReceiptIds && generalReceiptIds.length > 0) {
      for (const generalReceiptId of generalReceiptIds) {
        await generalout.findOneAndDelete({ _id: generalReceiptId });
      }
    }

    // Delete associated scaffolding transactions
    const scaffoldingReceiptIds = productEdit.scaffoldinginreceipt;
    if (scaffoldingReceiptIds && scaffoldingReceiptIds.length > 0) {
      for (const scaffoldingReceiptId of scaffoldingReceiptIds) {
        await scaffoldingout.findOneAndDelete({ _id: scaffoldingReceiptId });
      }
    }

    // Delete associated farma transactions
    const farmaReceiptIds = productEdit.farmaitemreceipt;
    if (farmaReceiptIds && farmaReceiptIds.length > 0) {
      for (const farmaReceiptId of farmaReceiptIds) {
        await farmaout.findOneAndDelete({ _id: farmaReceiptId });
      }
    }
    
    const additionalChargeIds = productEdit.additionalcharges;
    if (additionalChargeIds && additionalChargeIds.length > 0) {
      for (const additionalChargeId of additionalChargeIds) {
        await additionalcharge.findOneAndDelete({ _id: additionalChargeId });
      }
    }

    res.redirect('/ttreceiptall');
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.get('/deletemoney/:productId/:receiptId', async (req, res) => {
  try {
    const productId = req.params.productId;
    const receiptId = req.params.receiptId;
    
    // Find and delete the product by productId
    const productEdit = await moneyinandout.findOneAndDelete({ _id: productId });

    if (!productEdit) {
      return res.status(404).send('Product not found');
    }

    // Redirect to /addmoney with the receiptId
    res.redirect(`/addmoney/${receiptId}`);

  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.get('/deletemoney/:id', async (req, res) => {
  try {
    const userId = req.params.id;
    const productEdit = await moneyinandout.findOneAndDelete({ _id: userId });

    if (!productEdit) 
    {
      return res.status(404).send('Product not found');
    }

    res.redirect('/ttdashboard');

  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});



router.get('/Attachorderno/:id', async (req, res) => {
  try {
    const userId = req.params.id;
    const productEdit = await ttreceipt.findOne({ _id: userId });

    if (productEdit) {
      res.render('attachordernoedit', { productEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


 












router.get('/newtransportchallan/:id', async (req, res) => {
  try {
    const receiptId = req.params.id;

    // Use the correct field to query for the existing product
    const receiptEdit = await ttreceipt.findOne({ _id: receiptId })
    .populate('receiptclientname')
    .populate('receiptclientsitename')
    .populate('additionalcharges')
    .populate({
      path: 'scaffoldingitemreceipt',
      populate: {
          path: 'onngoing',
          model: 'returnitem',  // Assuming the model name for returnitem
      }
  })

    .populate({
        path: 'generalitemreceipt',
        populate: {
            path: 'onngoing',
            model: 'returnitem',  // Assuming the model name for returnitem
        }
    })

    .populate('moneyreceipt')
    .populate('generalinreceipt')
    .populate({
      path:'farmaitemreceipt',
      populate:{
        path: 'onngoing',
        model: 'farmain',
      }
    });



    if (receiptEdit) {
      res.render('newtransportchallan', { receiptEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});













 


 router.put('/updateComment/:id', async (req, res) => {
  const id = req.params.id; // Correctly extract the 'id' parameter
  const { comment } = req.body; // Destructure 'comment' from the request body

  console.log(comment);

  try {
    const updatedDocument = await ttreceipt.findByIdAndUpdate(id, { comment }, { new: true });

    if (!updatedDocument) {
      // Handle the case where the document with the provided ID is not found
      return res.status(404).json({ error: 'Document not found' });
    }

    res.json(updatedDocument);
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});




 router.get('/receipt1234', isLoggedIn , async (req, res) => {

  const latestSerialNumber = await ttreceipt.findOne({}, {}, { sort: { 'receiptChallannumber': -1 } });
  let nextSerialNumber = 'TT/0001';
  const transportData = await transport.find();
  if (latestSerialNumber) {
    const currentNumber = parseInt(latestSerialNumber.receiptChallannumber.split('/')[1], 10);
    nextSerialNumber = `TT/${(currentNumber + 1).toString().padStart(4, '0')}`;
}
  const allproducts = await productModel.find();
  console.log(nextSerialNumber);
  const godowns = (await require('./stockModels').Godown.find({ active: true }).lean()).sort((x, y) => (x.order - y.order) || (new Date(x.createdAt) - new Date(y.createdAt)));
  res.render('receipt1234', { allproducts,nextSerialNumber,transport: transportData, godowns});
 
});
router.get('/quotation', (req, res) => {
  const quotationData = {
    company: {
      name: "TT Construction & Scaffolding Rentals",
      address: "J-324 Adarsh Colony, Faridabad",
      phone: "9315792003",
      email: "loveleen_sb@ar.iitr.ac.in"
    },
    project: "Park Plaza",
    size: "30 ft × 40 ft",
    rent: "₹800 per day",
    minDays: 15,
    lumpsum: "₹50,000",
    terms: [
      "Minimum rental duration: 15 days.",
      "If rented, daily charge is ₹800 per day (lumpsum option not applicable).",
      "Service lift/stair will be used for scaffolding to top floor.",
      "If on daily rental basis, transport will be charged extra.",
      "Lumpsum option includes labour, transport, and erection/removal.",
    "For daily rental, transport charges are ₹1,200 for delivery to site and ₹2,000 for return from site."
    ]
  };

  // Pass quotationData into the EJS file
  res.render('quotationprint', quotationData);
});


router.post('/receipt1234', isLoggedIn, async (req, res) => {
  try
   {
    const  user = await userModel.findOne({username : req.session.passport.user})
    console.log(req.body);
    const receipttt = await ttreceipt.create({ 
  receiptChallannumber: req.body.serialNumber,
  receiptdate: new Date(req.body.datetimereceipt + 'Z'),
  nutboltfarma : req.body.nutboltfarma,
  keyfarma : req.body.keyfarma,
  Attachorderno : req.body.Attachorderno,
  callafter : req.body.callafter,
  // Godown the material leaves from (optional; returns go back to it)
  godown: /^[a-f\d]{24}$/i.test(String(req.body.godown || '')) ? req.body.godown : undefined,
  transportinfo: req.body.transport ,
  eveningTime : req.body.eveningTime,
  Issuedby : user.fullname,
});

 let clientId;
    // Owner / labour contractor / don't know / anything typed
    const proffession = String(req.body.Proffession || '').trim().slice(0, 60);
    // Optional client comment (folded away behind "+ Comment" on the form)
    const clientComment = String(req.body.comment || '').trim().slice(0, 200);
    // Same name + phone + address = same client (profession is not part of the match,
    // so choosing one for an old client updates it instead of making a duplicate)
    const existingClient = await Client.findOne({
      clientName: req.body.Name,
      phone: req.body.Phone,
      address: req.body.Address,
    });

    if (existingClient)
    {
      clientId = existingClient._id;
      const changes = {};
      if (proffession && proffession !== existingClient.Proffession) changes.Proffession = proffession;
      if (clientComment && clientComment !== existingClient.comment) changes.comment = clientComment;
      if (Object.keys(changes).length) await Client.updateOne({ _id: clientId }, { $set: changes });
    }
    else {
      const capitalizeFirstLetter = (string) => {
        // Trim the string to remove leading and trailing white spaces
        string = string.trim();
    
        // Remove the last character if it is a space
        if (string.length > 0 && string.charAt(string.length - 1) === ' ') {
            string = string.slice(0, -1);
        }
    
        // Check if the string is empty after trimming and removing the last space
        if (string.length === 0) {
            return string;
        }
    
        // Capitalize the first letter and return the result
        return string.charAt(0).toUpperCase() + string.slice(1);
    };
    


    
      
      const newClient = await Client.create({
        clientName: capitalizeFirstLetter(req.body.Name),
        phone: req.body.Phone,
        address: capitalizeFirstLetter(req.body.Address),
        Proffession: proffession || undefined,
        comment: clientComment || undefined,
      });

      clientId = newClient._id;
    }
    const existingClientt = await Client.findOne({ 
         _id:clientId,
    });
    const receiptt = await ttreceipt.findById(receipttt);
   
    await Client.findByIdAndUpdate(clientId, {
      $push: { receiptinit: receipttt._id }
    });



receiptt.receiptclientname = existingClientt.id;  
await receiptt.save();




if (req.body.Namesite || req.body.Phonesite || req.body.Addresssite || req.body.commentsite) {

  const newClientsite = await Clientsite.create({
    clientNamesite: req.body.Namesite,
    phonesite: req.body.Phonesite,
    addresssite: req.body.Addresssite,
    commentsite: req.body.commentsite,
    client: clientId,
  });

  receiptt.receiptclientsitename = newClientsite.id;
  await receiptt.save();
}

const Additionalchargesnames = ensureArray(req.body['Additionalchargesname[]']);
const AdditionalchargesAmounts = ensureArray(req.body['AdditionalchargesAmount[]']);   
console.log(AdditionalchargesAmounts);
console.log("Additional chargesAmounts");
if (Additionalchargesnames && Additionalchargesnames.length > 0 && AdditionalchargesAmounts[0] !== "")  {
  try {
    console.log("Additional chargesAmounts");
    // Process the data
    for (let i = 0; i < Additionalchargesnames.length; i++) {
      const currentAdditionalchargesname = Additionalchargesnames[i];
      const currentAdditionalchargesAmount = AdditionalchargesAmounts[i];

      try {
        const product = await additionalcharge.create({
          additionalchargesName: currentAdditionalchargesname,
          additionalchargesCost: currentAdditionalchargesAmount,
          recieptt: receiptt._id,
        });
        receiptt.additionalcharges.push(product.id); 
        await receiptt.save();
      } catch (error) {
        console.error(`Error saving data for ${currentAdditionalchargesname}:`, error);
      }
    }
  } catch (error) {
    console.error('Error processing additional charges:', error);
  }
} else {
  console.log('No additional charges to process.');
}




const items = ensureArray(req.body['item[]']);
const quantities = ensureArray(req.body['quantity[]']);
const datetimes = ensureArray(req.body['datetime[]']);
const rents = ensureArray(req.body['rent[]']);

let generalsentence = ''; 

if(items && quantities)
{

  if (items.length === quantities.length && quantities.length === datetimes.length && datetimes.length === rents.length) 
  {
    for (let i = 0; i < items.length; i++) {

      const itemWithStock = items[i];      
      const itemName = itemWithStock.replace(/\s*\(\-?\d+\sin\sstock\)/i, '');

      const quantity = parseInt(quantities[i]);
let datetimeString;

if (req.body.eveningTime !== 'yes') {
  datetimeString = datetimes[i];
} else {
  datetimeString = req.body.datetimereceipt;
}

const datetime = moment.utc(datetimeString).toDate();


      generalsentence += ` ${itemName} - ${quantity}pcs - Rs${rents[i]} ,`;
      console.log(generalsentence);

      try {
        const product = await generalout.create({
          itemoutname: itemName,
          Quantity: quantity,
          Dateandtime: datetime,
          rent: parseFloat(rents[i]),
        });
        
        const existingClient = await productModel.findOne({
          itemName: itemName,
        });
        
        receiptt.generalitemreceipt.push(product.id);  
        await receiptt.save();
        if (existingClient) {
          existingClient.workingQuantity = existingClient.workingQuantity - quantity;
          await existingClient.save();
        }   
        console.log('done');
        
      } 
      catch (error) 
      {
        console.error(`Error saving data for ${itemName}:`, error);
      }
    }

  } 
  else {
    console.error('Mismatched array lengths in the input data.');
  }
}
else{
  console.log('not done');
}






// =============================================
// GET ALL FORM DATA
// =============================================

const datetimescaffolding = ensureArray(req.body['datetimee[]']);
const lengthscaffolding = ensureArray(req.body['length[]']);
const heightscaffolding = ensureArray(req.body['height[]']);
const breadthscaffolding = ensureArray(req.body['breadthscaffolding[]']);
const quantityscaffolding = ensureArray(req.body['quantityscaffolding[]']);
const multipledayscaffolding = ensureArray(req.body['ratemultipledayscaffolding[]']);
const noofdaysscaffolding = ensureArray(req.body['numberofdaysscaffolding[]']);
const rateafterdaysscaffolding = ensureArray(req.body['Rentafterdaysscaffolding[]']);

const labourupsscaffolding = ensureArray(req.body['Labourup[]']);
const labourdownsscaffolding = ensureArray(req.body['Labourdown[]']);
const transportdownsscaffolding = ensureArray(req.body['Transportdown[]']);
const transportupsscaffolding = ensureArray(req.body['Transportup[]']);

// SCAFFOLDING ITEM QUANTITIES

const cuplock10ftoutscaffolding = ensureArray(req.body['Cuplock10ftscaffolding[]']);
const cuplock5ftoutscaffolding = ensureArray(req.body['Cuplock5ftscaffolding[]']);
const ledger5ftoutscaffolding = ensureArray(req.body['ledger5ftscaffolding[]']);
const ledger3ftoutscaffolding = ensureArray(req.body['ledger3ftscaffolding[]']);
const pinoutscaffolding = ensureArray(req.body['pinscaffolding[]']);
const cuplock8ftoutscaffolding = ensureArray(req.body['Cuplock8ftscaffolding[]']);
const ledger6ft5inchftoutscaffolding = ensureArray(req.body['ledger6.5ftscaffolding[]']);
const wheelscaffolding = ensureArray(req.body['wheelscaffolding[]']);
const Woodernchali = ensureArray(req.body['Woodernchali[]']);
const Steelchali = ensureArray(req.body['Steelchali[]']);

// NEW ITEMS

const basejackoutscaffolding = ensureArray(req.body['Basejackscaffolding[]']);
const ledger1_5ftoutscaffolding = ensureArray(req.body['ledger1.5ftscaffolding[]']);


console.log(datetimescaffolding);
console.log('datetimescaffolding');

let scaffoldingsentence = '';


// =============================================
// INVENTORY DEDUCTION FUNCTION
// =============================================

async function deductScaffoldingStock(itemName, issuedQuantity) {

    const product = await productModel.findOne({
        itemName: itemName
    });

    if (!product) {
        console.warn(`Inventory item not found: ${itemName}`);
        return;
    }

    const quantity = Number(issuedQuantity) || 0;

    product.workingQuantity =
        (Number(product.workingQuantity) || 0) - quantity;

    await product.save();
}


// =============================================
// PROCESS SCAFFOLDING
// =============================================

if (
    lengthscaffolding[0] !== '' &&
    heightscaffolding[0] !== ''
) {

    for (let i = 0; i < lengthscaffolding.length; i++) {

        console.log(datetimescaffolding[0]);

        let datetimeString;

        if (req.body.eveningTime === 'yes') {

            // Set to next day 8:30 AM
            const now = new Date();

            now.setDate(now.getDate() + 1);
            now.setHours(8, 30, 0, 0);

            datetimeString = now.toISOString();

        } else {

            // Use provided datetime
            datetimeString = datetimescaffolding[i] + 'Z';

        }


        // =============================================
        // SAVE SCAFFOLDING OUT RECORD
        // =============================================

        const newscaffolding = await scaffoldingout.create({

            Dateandtimescaffolding: datetimeString,

            lengthoutscaffolding: lengthscaffolding[i],
            heightoutscaffolding: heightscaffolding[i],
            quantityscaffolding: quantityscaffolding[i],
            breadthscaffolding: breadthscaffolding[i],

            rentmultipledayscaffolding: multipledayscaffolding[i],
            numberofdayscaffolding: noofdaysscaffolding[i],
            rateafterdayscaffolding: rateafterdaysscaffolding[i],

            // EXISTING ITEMS

            cuplock10ftno: Number(cuplock10ftoutscaffolding[i]) || 0,
            cuplock5ftno: Number(cuplock5ftoutscaffolding[i]) || 0,
            cuplock8ftno: Number(cuplock8ftoutscaffolding[i]) || 0,

            ledger5ftno: Number(ledger5ftoutscaffolding[i]) || 0,
            ledger3ftno: Number(ledger3ftoutscaffolding[i]) || 0,
            ledger6ft5inchno: Number(ledger6ft5inchftoutscaffolding[i]) || 0,

            pinscaffoldingno: Number(pinoutscaffolding[i]) || 0,

            wheelscaffolding: Number(wheelscaffolding[i]) || 0,

            woodernchaliscaffolding: Number(Woodernchali[i]) || 0,
            steelchalscaffolding: Number(Steelchali[i]) || 0,

            // NEW ITEMS

            basejackno: Number(basejackoutscaffolding[i]) || 0,

            ledger1_5ftno: Number(ledger1_5ftoutscaffolding[i]) || 0,

            // LABOUR AND TRANSPORT

            labourfitting: labourupsscaffolding[i],
            labourremoving: labourdownsscaffolding[i],

            transportgoing: transportupsscaffolding[i],
            transportcoming: transportdownsscaffolding[i]

        });


        // =============================================
        // DEDUCT INVENTORY QUANTITIES
        // =============================================

        // Cuplock 10ft
        await deductScaffoldingStock(
            'Cuplock 10ft',
            cuplock10ftoutscaffolding[i]
        );

        // Cuplock 5ft
        await deductScaffoldingStock(
            'Cuplock 5ft',
            cuplock5ftoutscaffolding[i]
        );

        // Cuplock 8ft
        await deductScaffoldingStock(
            'Cuplock 8ft',
            cuplock8ftoutscaffolding[i]
        );

        // Ledger 5ft
        await deductScaffoldingStock(
            'Ledger 5ft',
            ledger5ftoutscaffolding[i]
        );

        // Ledger 3ft
        await deductScaffoldingStock(
            'Ledger 3ft',
            ledger3ftoutscaffolding[i]
        );

        // Ledger 6.5ft
        await deductScaffoldingStock(
            'Ledger 6.5ft',
            ledger6ft5inchftoutscaffolding[i]
        );

        // Pin
        await deductScaffoldingStock(
            'Pin',
            pinoutscaffolding[i]
        );

        // Wheel
        await deductScaffoldingStock(
            'Wheel',
            wheelscaffolding[i]
        );

        // Wooden Chali
        await deductScaffoldingStock(
            'Woodern Chali',
            Woodernchali[i]
        );

        // Steel Chali
        await deductScaffoldingStock(
            'Steel Chali',
            Steelchali[i]
        );


        // =============================================
        // NEW INVENTORY DEDUCTIONS
        // =============================================

        // Base Jack
        await deductScaffoldingStock(
            'Base Jack',
            basejackoutscaffolding[i]
        );

        // Ledger 1.5ft
        await deductScaffoldingStock(
            'Ledger 1.5ft',
            ledger1_5ftoutscaffolding[i]
        );


        // =============================================
        // CREATE SCAFFOLDING DESCRIPTION
        // =============================================

        scaffoldingsentence +=
            `Scaffolding ${lengthscaffolding[i]}' X ` +
            `${heightscaffolding[i]}' X ${breadthscaffolding[i]}`;


        const scaffoldingitem = [

            { size: 'Cuplock 10ft', value: cuplock10ftoutscaffolding[i] },
            { size: 'Cuplock 5ft', value: cuplock5ftoutscaffolding[i] },
            { size: 'Cuplock 8ft', value: cuplock8ftoutscaffolding[i] },

            { size: 'Ledger 5ft', value: ledger5ftoutscaffolding[i] },
            { size: 'Ledger 3ft', value: ledger3ftoutscaffolding[i] },
            { size: 'Ledger 6.5ft', value: ledger6ft5inchftoutscaffolding[i] },

            { size: 'Pin', value: pinoutscaffolding[i] },

            // NEW ITEMS

            { size: 'Base Jack', value: basejackoutscaffolding[i] },
            { size: 'Ledger 1.5ft', value: ledger1_5ftoutscaffolding[i] },

            { size: 'Wheel', value: wheelscaffolding[i] },
            { size: 'Woodern Chali', value: Woodernchali[i] },
            { size: 'Steel Chali', value: Steelchali[i] }

        ];


        scaffoldingitem.forEach(item => {

            const itemQuantity = Number(item.value) || 0;

            if (itemQuantity > 0) {

                scaffoldingsentence +=
                    `, ${item.size} - ${itemQuantity}`;

            }

        });


        // =============================================
        // LINK SCAFFOLDING TO RECEIPT
        // =============================================

        receiptt.scaffoldingitemreceipt.push(newscaffolding._id);

        await receiptt.save();


        console.log('Scaffolding saved successfully:', newscaffolding._id);

    }

}



const datetimefarma = ensureArray(req.body['datetimefarma[]']);
const length1farma = ensureArray(req.body['length1[]']);
const length2farma = ensureArray(req.body['length2[]']);
const quantityfarma = ensureArray(req.body['quantityfarma[]']);
const ratefarma = ensureArray(req.body['ratefarma[]']);

console.log(datetimefarma);
const heightfarmaa = ensureArray(req.body['heightfarma[]']);

console.log(heightfarmaa);
const farmaplate9inch = ensureArray(req.body['farmaplate9inch[]']);
const farmaplate12inch = ensureArray(req.body['farmaplate12inch[]']);
const farmaplate15inch = ensureArray(req.body['farmaplate15inch[]']);
const farmaplate18inch = ensureArray(req.body['farmaplate18inch[]']);
const farmaplate21inch = ensureArray(req.body['farmaplate21inch[]']);
const farmaplate24inch = ensureArray(req.body['farmaplate24inch[]']);
const farmaplate27inch = ensureArray(req.body['farmaplate27inch[]']);
console.log(length1farma.length);
console.log(length2farma.length );
console.log(length1farma);
console.log(length2farma);
console.log('farmaplate');

let farmasentence = ''; 
if((length1farma.every(value => typeof value === 'string' && value.trim() !== '') &&
length2farma.every(value => typeof value === 'string' && value.trim() !== '')))
{

  for (let i = 0; i < datetimefarma.length; i++) 
  {
    let datetimeString = datetimefarma[i]; // default from frontend

    if (req.body.eveningTime === 'yes') {
      // If "Next Day" is ticked, use another datetime or adjust
      datetimeString = req.body.datetimereceipt || datetimefarma[i];
    }
    
    const datetimeFormatted = moment.utc(datetimeString).toDate(); // convert to UTC format
    
const newfarmaout = await farmaout.create({

  Dateandtimefarma: datetimeFormatted,
    length1farma: length1farma[i],
    length2farma: length2farma[i],
    heightfarma : heightfarmaa[i],
    plate9inchfarma: farmaplate9inch[i],
    plate12inchfarma:farmaplate12inch[i],
    plate15inchfarma:farmaplate15inch[i],
    plate18inchfarma:farmaplate18inch[i],
    plate21inchfarma:farmaplate21inch[i],
    plate24inchfarma: farmaplate24inch[i],
    plate27inchfarma:farmaplate27inch[i],
    rentpersetfarma:ratefarma[i],
    noofsetsfarma:quantityfarma[i],
  });
  

  farmasentence += `Farma ${length1farma[i]} X ${length2farma[i]} ${heightfarmaa[i]} - ${quantityfarma[i]} - ${ratefarma[i]}`;
  
  const plateSizes = [
    { size: '9 inch', value: farmaplate9inch[i] },
    { size: '12 inch', value: farmaplate12inch[i] },
    { size: '15 inch', value: farmaplate15inch[i] },
    { size: '18 inch', value: farmaplate18inch[i] },
    { size: '21 inch', value: farmaplate21inch[i] },
    { size: '24 inch', value: farmaplate24inch[i] },
    { size: '27 inch', value: farmaplate27inch[i] }
  ];
  
  plateSizes.forEach(plate => {
    if (plate.value && !isNaN(plate.value) && plate.value !== 0) {
      farmasentence += `, ${plate.size} - ${plate.value}`;
    }
  });
  
  console.log(farmasentence);


  receiptt.farmaitemreceipt.push(newfarmaout.id);  
  await receiptt.save();


let heightfinall;


if (heightfarmaa[i] == 'Height 5ft'){
  heightfinall = 3;
}
else if (heightfarmaa[i] == 'Height 6ft'){
  heightfinall = 4;
}
else if (heightfarmaa[i] == 'Height 9ft'){
  heightfinall = 5;
}
else if (heightfarmaa[i] == 'Height 10ft'){
  heightfinall = 6;
}

  const farma9inchquantity = await productModel.findOne({
    itemName: 'Farma Plate 9"',     
    itemCategory : heightfinall,
  });


  farma9inchquantity.workingQuantity = farma9inchquantity.workingQuantity-farmaplate9inch[i];
  await farma9inchquantity.save();

  const farma12inchquantity = await productModel.findOne({
    itemName: 'Farma Plate 12"',     
    itemCategory:heightfinall,
  });
  console.log(farma12inchquantity);
  farma12inchquantity.workingQuantity = farma12inchquantity.workingQuantity-farmaplate12inch[i];
  await farma12inchquantity.save();

  const farma15inchquantity = await productModel.findOne({
    itemName: 'Farma Plate 15"',     
    itemCategory:heightfinall,
  });
  farma15inchquantity.workingQuantity = farma15inchquantity.workingQuantity-farmaplate15inch[i];
  await farma15inchquantity.save();

  const farma18inchquantity = await productModel.findOne({
    itemName: 'Farma Plate 18"',     
    itemCategory:heightfinall,
  });
  farma18inchquantity.workingQuantity = farma18inchquantity.workingQuantity-farmaplate18inch[i];
  await farma18inchquantity.save();

  const farma21inchquantity = await productModel.findOne({
    itemName: 'Farma Plate 21"',     
    itemCategory:heightfinall,
  });
  farma21inchquantity.workingQuantity = farma21inchquantity.workingQuantity-farmaplate21inch[i];
  await farma21inchquantity.save();

  const farma24inchquantity = await productModel.findOne({
    itemName: 'Farma Plate 24"',     
    itemCategory:heightfinall,
  });
  farma24inchquantity.workingQuantity = farma24inchquantity.workingQuantity-farmaplate24inch[i];
  await farma24inchquantity.save();

  const farma27inchquantity = await productModel.findOne({
    itemName: 'Farma Plate 27"',     
    itemCategory:heightfinall,
  });
  farma27inchquantity.workingQuantity = farma27inchquantity.workingQuantity-farmaplate27inch[i];
  await farma27inchquantity.save();
  console.log(i);
  }


  
}
try {
  const advanceAmounts = req.body['AdvanceAmount'] || req.body['AdvanceAmount[]'];
  const modesOfPayment = req.body['modeofpayment'] || req.body['modeofpayment[]'];

  const amounts = Array.isArray(advanceAmounts) ? advanceAmounts : [advanceAmounts];
  const modes = Array.isArray(modesOfPayment) ? modesOfPayment : [modesOfPayment];

  for (let i = 0; i < amounts.length; i++) {
    const amount = amounts[i];
    const mode = modes[i];

    if (!amount || isNaN(amount) || !mode || mode.trim() === '') continue;

    const moneyin = await moneyinandout.create({
  inandout: '1',
  amount: amount,
  Dateandtimeinandout: req.body.datetimereceipt + 'Z',
  modeofpayment: mode,
  comment: require('./advanceNote').withOrderNo('Receipt advance ' + req.body.serialNumber + ' ' + req.body.Name, '', req.body.Attachorderno),   // ends with the Attach Order No
  transactionType: 'Rent',
  receipt: receipttt._id
});

    receiptt.moneyreceipt.push(moneyin.id);
  }

  await receiptt.save();
} catch (err) {
  console.error('💥 Error while saving advance entries:', err);
  return res.status(500).send('Something went wrong while saving advances.');
}



try {
  const datetime = moment.utc().toDate(); 
  const daybookEntry = await Daybook.create({

    daybookinandout: 'New Receipt ' + req.body.serialNumber + ' created for ' + req.body.datetimereceipt +' for '+  req.body.Name  +' '+ req.body.Address +' ' + 'Security ' + req.body.AdvanceAmount  + ' Rs ' +
    items.length  + '  general items '  +' '+ generalsentence  +' '+ farmasentence + ' ' + scaffoldingsentence ,
    Dateandtimedaybook: datetime+ 'Z' ,
    maker: user.username,

  });
  console.log('Daybook entry created:', daybookEntry);
} catch (error) {
  console.error('Error creating daybook entry:', error);
}




res.redirect(`/print/${receiptt.id}`);


}
  catch (error) {
    // Handle errors
    if (error.name === 'ValidationError') {
      // Validation error response
      res.status(400).send('Validation Error: ' + error.message);
    } else {
      // Log the full error for debugging
      console.error(error);
      res.status(500).send('Internal Server Error');
    }
  }
});

router.get('/poojaproduct', function(req, res, next){
  res.render('poojaproduct');
});

router.post('/poojaproduct', async function(req, res){
  try {
    console.log(req.body);
     const product = await pooja.create({
      Itemname: req.body.itemName,
        sellingrate: req.body.sellingprice,
        quantity:req.body.totalquantity,        
        Buyingrate : req.body.buyingprice,
        comment : req.body.Comment,
   });   
     res.redirect('/poojaproductall');

  } catch (error) {
     // Handle error, e.g., send an error response
     res.status(500).send('Internal Server Error');
  }
});

router.get('/poojaproductall', async function (req, res) {
  let allproducts = await pooja.find();
  res.render( 'poojaproductall', {allproducts} );
 
});
router.get('/editpooja/:id', async (req, res) => {
  try {
    const userId = req.params.id;

    // Use the correct field to query for the existing product
    const productEdit = await pooja.findOne({ _id: userId });

    if (productEdit) {
      res.render('poojaproductedit', { productEdit }); // Pass the product information as an object
    } else {
      // Handle the case where the product with the given ID is not found
      res.status(404).send('Product not found');
    }
  } catch (error) {
    // Handle any potential errors (e.g., database errors)
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});
router.get('/deletepoojaitem/:id', async (req, res) => {
  try {
    const userId = req.params.id;
    const productEdit = await pooja.findOneAndDelete({ _id: userId });

    if (!productEdit) {
      return res.status(404).send('Product not found');
    }

    res.redirect('/poojaproductall');
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});

router.post('/editpoojaitem/:id', async (req, res) => {
  const updateData = {

    Itemname: req.body.itemName,
    sellingrate: req.body.sellingprice,
    quantity:req.body.totalquantity,        
    Buyingrate : req.body.buyingprice, 
    comment : req.body.Comment,  
  };

  const productId = req.params.id;

  try {
      const updatedProduct = await pooja.findByIdAndUpdate(
          productId,
          updateData,
          { new: true } 
      );

      if (!updatedProduct) {
          return res.status(404).send('Product not found');
      }

    
      res.redirect('/poojaproductall');
  } catch (error) {
      console.error(error);
      res.status(500).send('Internal Server Error');
  }
});




module.exports = router;
