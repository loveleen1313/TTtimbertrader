/*
  Practice copy of the software: try anything, the real business data is not touched.

    node scripts/practice.js            start it on http://localhost:3001
    node scripts/practice.js --open     also open it in the browser (Desktop icon "TT Practice")
    node scripts/practice.js --fresh    first throw away the practice work and copy the newest backup again

  - It has its own database, TTpractice. It is filled from the newest backup folder on this computer
    (Documents\TT-backups), so the real database is not even read.
  - The software runs with TT_PRACTICE=1 (routes/practiceMode.js): orange mark on every page and printed paper,
    WhatsApp, calls and Print at shop are off.
  - "Start fresh" on a page ends the software with code 75; then the copy is made again here and it starts again.
*/
const path = require('path'), fs = require('fs'), os = require('os'), zlib = require('zlib'), readline = require('readline');
const { spawn } = require('child_process');
const root = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env'), quiet: true });
const { MongoClient, BSON: { EJSON } } = require('mongodb');

const NAME = 'TTpractice', AGAIN = 75, PORT = process.env.PRACTICE_PORT || '3001';
const BACKUPS = path.join(os.homedir(), 'Documents', 'TT-backups');
const SKIP = new Set(['loginsessions', 'shopprinters']);      // logins of the real site, and the shop's printer
const parts = /^(mongodb(?:\+srv)?:\/\/[^/]+)\/([^?]*)(.*)$/.exec(process.env.MONGO_URI || '');
const hide = m => String(m).replace(/mongodb(\+srv)?:\S+/g, '(hidden)');
const stop = m => { console.error('\n' + hide(m)); process.exit(1); };
if (!parts) stop('The database address in .env is missing.');
if (!parts[2] || parts[2].toLowerCase() === NAME.toLowerCase()) stop('The real database has no name of its own in .env. Nothing was started.');
const URI = parts[1] + '/' + NAME + parts[3];

const newest = () => fs.existsSync(BACKUPS) && fs.readdirSync(BACKUPS)
  .filter(n => /^\d{4}-\d{2}-\d{2}_\d{4}$/.test(n) && fs.existsSync(path.join(BACKUPS, n, 'manifest.json'))).sort().pop();

async function copy(db) {
  if (db.databaseName !== NAME) throw new Error('wrong database, nothing was changed');
  const from = newest(); if (!from) throw new Error('No backup found in ' + BACKUPS);
  const dir = path.join(BACKUPS, from), manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const indexes = EJSON.parse(fs.readFileSync(path.join(dir, 'indexes.json'), 'utf8'), { relaxed: false });
  console.log('Making the practice copy from the backup of ' + from.replace('_', ' ') + ' ...');
  await db.collection('practiceinfo').deleteMany({});           // no note = the copy is not complete
  // Four at a time: quicker, and still light for the database
  const four = async (list, work) => { const left = [...list]; await Promise.all([1, 2, 3, 4].map(async () => { while (left.length) await work(left.shift()); })); };
  const old = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name).filter(n => !['practiceinfo', 'loginsessions'].includes(n));
  await four(old, n => db.collection(n).deleteMany({}));
  let total = 0;
  const names = Object.entries(manifest.collections).filter(([n]) => !SKIP.has(n)).sort((a, b) => b[1] - a[1]);   // the biggest first
  await four(names, async ([name, count]) => {
    const to = db.collection(name); let batch = [], n = 0;
    const save = async () => { if (batch.length) { await to.insertMany(batch, { ordered: false }); n += batch.length; batch = []; } };
    for await (const line of readline.createInterface({ input: fs.createReadStream(path.join(dir, name + '.jsonl.gz')).pipe(zlib.createGunzip()), crlfDelay: Infinity })) {
      if (line) batch.push(EJSON.parse(line, { relaxed: false }));
      if (batch.length >= 2000) await save();
    }
    await save();
    if (n !== count) throw new Error(name + ': ' + n + ' of ' + count + ' records');
    for (const { key, name: iname, v, ns, background, ...rest } of indexes[name] || []) if (iname !== '_id_') await to.createIndex(key, { name: iname, ...rest });
    total += n;
  });
  await db.collection('practiceinfo').insertOne({ from, at: new Date(), records: total });
  console.log('Practice copy ready: ' + total + ' records.');
}

async function prepare(fresh) {
  const client = await new MongoClient(URI, { serverSelectionTimeoutMS: 30000 }).connect();
  try {
    const db = client.db();
    if (fresh || !(await db.collection('practiceinfo').findOne())) await copy(db);
  } finally { await client.close(); }
}

function run() {
  const child = spawn(process.execPath, [path.join(root, 'bin', 'www')], { cwd: root, stdio: 'inherit', env: { ...process.env, MONGO_URI: URI, PORT, TT_PRACTICE: '1' } });
  const end = () => child.kill(); process.once('SIGINT', end).once('SIGTERM', end);
  child.on('exit', async code => {
    process.removeListener('SIGINT', end).removeListener('SIGTERM', end);
    if (code !== AGAIN) process.exit(code || 0);
    try { await prepare(true); } catch (e) { stop('The fresh copy did not work: ' + e.message); }
    run();
  });
}

const site = 'http://localhost:' + PORT, answers = () => fetch(site + '/version', { signal: AbortSignal.timeout(5000) }).then(r => r.ok, () => false);
const show = () => { if (process.argv.includes('--open') && process.platform === 'win32') spawn('cmd', ['/c', 'start', '', site], { stdio: 'ignore', windowsHide: true }).unref(); };

(async () => {
  if (await answers()) { console.log('\n  The practice software is already running: ' + site + '\n'); show(); return setTimeout(() => process.exit(0), 1500); }
  await prepare(process.argv.includes('--fresh'));
  const ip = Object.values(os.networkInterfaces()).flat().find(a => a.family === 'IPv4' && !a.internal && /^192\.168\./.test(a.address));
  console.log('\n  PRACTICE software:  http://localhost:' + PORT + (ip ? '\n  From a phone on the same Wi-Fi:  http://' + ip.address + ':' + PORT : '') + '\n  Keep this window open. Close it to stop.\n');
  run();
  for (let n = 0; n < 60; n++) { if (await answers()) return show(); await new Promise(ok => setTimeout(ok, 1000)); }
})().catch(e => stop('Did not start: ' + e.message));
