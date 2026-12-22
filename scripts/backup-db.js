/*
  Nightly safety copy of the whole MongoDB database to this laptop.

  Every collection is saved as <name>.jsonl.gz (one record per line, Extended JSON, so
  ObjectIds and dates come back exactly as they were), plus indexes.json and manifest.json.
  Each copy goes in its own folder named by the India date and time, e.g. 2026-12-22_0200.

  Safe by design:
    - it only READS the database, never writes to it
    - a copy is written to "<folder>.partial" first, every file is read back and counted,
      and only then is it renamed, so a half-finished copy never looks like a good one
    - old copies are removed only after a new copy succeeded (the newest KEEP are kept)

  Usage (from the project folder):
    node scripts/backup-db.js                       backup to Documents\TT-backups
    node scripts/backup-db.js --out D:\somewhere    backup to another folder
  Log: backup.log in the backup folder.  Exit code 0 = good copy made, 1 = failed.
*/
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const fs = require('fs');
const os = require('os');
const zlib = require('zlib');
const readline = require('readline');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');
const { MongoClient, BSON } = require('mongodb');
const { EJSON } = BSON;

const KEEP = 30;
const outAt = process.argv.indexOf('--out');
const OUT = outAt > 0 ? process.argv[outAt + 1] : path.join(os.homedir(), 'Documents', 'TT-backups');
const URI = process.env.MONGO_URI;
const DONE = /^\d{4}-\d{2}-\d{2}_\d{4}$/;

fs.mkdirSync(OUT, { recursive: true });
const LOG = path.join(OUT, 'backup.log');
function log(msg) {
  const line = `${istStamp(new Date(), true)}  ${String(msg).split(URI || '\u0000').join('<MONGO_URI>')}`;
  console.log(line);
  fs.appendFileSync(LOG, line + os.EOL);
}
function istStamp(d, withSeconds) {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).reduce((a, x) => (a[x.type] = x.value, a), {});
  return withSeconds
    ? `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second} IST`
    : `${p.year}-${p.month}-${p.day}_${p.hour}${p.minute}`;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The laptop may have just woken up with Wi-Fi not back yet: try a few times.
async function connect() {
  for (let attempt = 1; ; attempt++) {
    const client = new MongoClient(URI, { serverSelectionTimeoutMS: 30000 });
    try {
      await client.connect();
      await client.db().command({ ping: 1 });
      return client;
    } catch (e) {
      await client.close().catch(() => {});
      if (attempt >= 4) throw e;
      log(`could not reach the database (try ${attempt}): ${e.message} - trying again in 3 minutes`);
      await sleep(3 * 60 * 1000);
    }
  }
}

async function dumpCollection(coll, file) {
  let n = 0;
  const cursor = coll.find({}, { batchSize: 1000 });
  async function* lines() {
    for await (const doc of cursor) {
      n++;
      yield EJSON.stringify(doc, { relaxed: false }) + '\n';
    }
  }
  await pipeline(Readable.from(lines()), zlib.createGzip({ level: 6 }), fs.createWriteStream(file));
  return n;
}

// Read the file back: every line must parse, and the count must match what was written.
async function verify(file) {
  let n = 0;
  const rl = readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    EJSON.parse(line, { relaxed: false });
    n++;
  }
  return n;
}

function prune() {
  const dirs = fs.readdirSync(OUT, { withFileTypes: true }).filter((d) => d.isDirectory());
  const good = dirs.map((d) => d.name)
    .filter((n) => DONE.test(n) && fs.existsSync(path.join(OUT, n, 'manifest.json')))
    .sort();
  for (const name of good.slice(0, Math.max(0, good.length - KEEP))) {
    fs.rmSync(path.join(OUT, name), { recursive: true, force: true });
    log(`removed old copy ${name}`);
  }
  // leftovers of copies that failed half way, older than a day
  for (const d of dirs.filter((d) => d.name.endsWith('.partial'))) {
    const full = path.join(OUT, d.name);
    if (Date.now() - fs.statSync(full).mtimeMs > 24 * 3600 * 1000) {
      fs.rmSync(full, { recursive: true, force: true });
      log(`removed unfinished copy ${d.name}`);
    }
  }
}

(async () => {
  if (!URI) throw new Error('MONGO_URI is missing in .env');
  const started = new Date();
  const name = istStamp(started, false);
  const final = path.join(OUT, name);
  const work = final + '.partial';
  if (fs.existsSync(final)) throw new Error(`a copy named ${name} already exists`);
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });

  log(`backup started -> ${final}`);
  const client = await connect();
  let total = 0;
  const counts = {};
  const indexes = {};
  try {
    const db = client.db();
    const colls = (await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray())
      .map((c) => c.name).filter((n) => !n.startsWith('system.')).sort();
    for (const c of colls) {
      const file = path.join(work, `${c}.jsonl.gz`);
      const written = await dumpCollection(db.collection(c), file);
      const read = await verify(file);
      if (read !== written) throw new Error(`${c}: wrote ${written} records but read back ${read}`);
      counts[c] = written;
      total += written;
      indexes[c] = await db.collection(c).indexes();
    }
    const bytes = colls.reduce((s, c) => s + fs.statSync(path.join(work, `${c}.jsonl.gz`)).size, 0);
    fs.writeFileSync(path.join(work, 'indexes.json'), EJSON.stringify(indexes, null, 1, { relaxed: false }));
    fs.writeFileSync(path.join(work, 'manifest.json'), JSON.stringify({
      database: db.databaseName,
      startedAt: started.toISOString(),
      finishedAt: new Date().toISOString(),
      collections: counts,
      totalRecords: total,
      compressedBytes: bytes,
      format: 'one Extended JSON (canonical) record per line, gzip',
    }, null, 1));
    fs.renameSync(work, final);
    log(`backup OK: ${colls.length} collections, ${total} records, ${(bytes / 1048576).toFixed(1)} MB`);
  } finally {
    await client.close().catch(() => {});
  }
  prune();
})().then(() => process.exit(0)).catch((e) => {
  try { log(`BACKUP FAILED: ${e && e.message ? e.message : e}`); } catch (_) { console.error(e); }
  process.exit(1);
});
