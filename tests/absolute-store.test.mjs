import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { loadKey, open, readKey, seal } from '../lib/absolute-crypto.mjs';
import { cwdHash, openStore } from '../lib/absolute-store.mjs';

const tmp = () => mkdtemp(join(tmpdir(), 'abs-store-'));

test('seal/open round-trips and rejects tampering', async () => {
  const key = await loadKey(await tmp());
  const buf = seal(key, { a: 'hola' });
  assert.deepEqual(open(key, buf), { a: 'hola' });
  buf[buf.length - 1] ^= 1;
  assert.throws(() => open(key, buf));
});

test('loadKey persists a 32-byte key with mode 0600; readKey never creates one', async () => {
  const dir = await tmp();
  assert.equal(await readKey(dir), null);
  await assert.rejects(access(join(dir, 'key')));
  const a = await loadKey(dir);
  assert.equal(a.length, 32);
  assert.deepEqual(await loadKey(dir), a);
  assert.equal((await stat(join(dir, 'key'))).mode & 0o777, 0o600);
});

test('add/list round-trips content and keeps it out of the database file in plain text', async () => {
  const dir = await tmp();
  const s = await openStore(dir);
  s.add('s1', { content: 'SECRETO-visible', kind: 'message', role: 'user', cwd: '/p' });
  s.add('s1', { content: 'otra', cwd: '/p' });
  assert.deepEqual(s.list('s1').map((r) => r.content), ['SECRETO-visible', 'otra']);
  assert.equal(s.list('s1', { limit: 1 })[0].content, 'otra');
  s.close();
  assert.equal((await readFile(join(dir, 'db.sqlite'))).includes('SECRETO-visible'), false);
  assert.equal((await stat(join(dir, 'db.sqlite'))).mode & 0o777, 0o600);
});

test('every session gets its own table', async () => {
  const dir = await tmp();
  const s = await openStore(dir);
  s.add('s1', { content: 'a', cwd: '/p' });
  s.add('s2', { content: 'b', cwd: '/p' });
  s.close();
  const raw = new DatabaseSync(join(dir, 'db.sqlite'));
  const tables = raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 's\\_%' ESCAPE '\\'").all();
  raw.close();
  assert.equal(tables.length, 2);
});

test('latest and sessions are scoped to the project', async () => {
  const s = await openStore(await tmp());
  s.add('a1', { content: 'resumen A', kind: 'summary', cwd: '/a' });
  s.add('b1', { content: 'resumen B', kind: 'summary', cwd: '/b' });
  assert.equal(s.latest('/a', { kind: 'summary' })[0].content, 'resumen A');
  assert.equal(s.latest('/c', { kind: 'summary' }).length, 0);
  assert.equal(s.latestSession('/b'), 'b1');
  assert.deepEqual(s.sessions({ cwd: '/a' }).map((x) => [x.session_id, x.rows]), [['a1', 1]]);
});

test('search finds decrypted content across sessions, case-insensitively', async () => {
  const s = await openStore(await tmp());
  s.add('s1', { content: 'Decidimos usar SQLite', cwd: '/p' });
  s.add('s2', { content: 'nada que ver', cwd: '/p' });
  assert.deepEqual(s.search('sqlite').map((r) => r.session_id), ['s1']);
  assert.equal(s.search('sqlite', { sessionId: 's2' }).length, 0);
});

test('cursor starts at 0 and persists', async () => {
  const dir = await tmp();
  const s = await openStore(dir);
  assert.equal(s.cursor('s1'), 0);
  s.setCursor('s1', 42);
  s.close();
  assert.equal((await openStore(dir)).cursor('s1'), 42);
});

test('rejects an unknown kind', async () => {
  const s = await openStore(await tmp());
  assert.throws(() => s.add('s1', { content: 'x', kind: 'nope', cwd: '/p' }), /kind inválido/);
});

test('create:false returns null and creates nothing when there is no store', async () => {
  const dir = await tmp();
  assert.equal(await openStore(dir, { create: false }), null);
  await assert.rejects(access(join(dir, 'db.sqlite')));
  await assert.rejects(access(join(dir, 'key')));
});

test('a tampered row fails to decrypt instead of returning garbage', async () => {
  const dir = await tmp();
  const s = await openStore(dir);
  s.add('s1', { content: 'x', cwd: '/p' });
  s.close();
  const raw = new DatabaseSync(join(dir, 'db.sqlite'));
  const { table_name } = raw.prepare('SELECT table_name FROM sessions').get();
  raw.exec(`UPDATE ${table_name} SET content = zeroblob(64)`);
  raw.close();
  const st = await openStore(dir);
  assert.throws(() => st.list('s1'));
});

test('setCursor on a new session records the given cwd, not the process cwd', async () => {
  const s = await openStore(await tmp());
  s.setCursor('s-new', 7, '/proyecto-x');
  assert.equal(s.latestSession('/proyecto-x'), 's-new');
  assert.equal(s.latestSession(process.cwd()), null);
  assert.equal(s.cursor('s-new'), 7);
});

test('20 parallel processes write to one store without "database is locked"', async () => {
  const dir = await tmp();
  (await openStore(dir)).close();
  const storeUrl = new URL('../lib/absolute-store.mjs', import.meta.url).href;
  const code = `import { openStore } from ${JSON.stringify(storeUrl)};
    const s = await openStore(process.env.ABSOLUTE_HOME);
    const sid = 'p' + process.pid;
    for (let i = 0; i < 15; i++) s.add(sid, { content: 'x' + i, cwd: '/p' });
    s.setCursor(sid, 1, '/p');
    s.close();`;
  const run = () => new Promise((resolve) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, ABSOLUTE_HOME: dir } });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (c) => resolve({ c, err }));
  });
  const results = await Promise.all(Array.from({ length: 20 }, run));
  assert.deepEqual(results.filter((r) => r.c !== 0).map((r) => r.err.split('\n')[0]), []);
  const s = await openStore(dir);
  assert.equal(s.sessions({ cwd: '/p', limit: 100 }).length, 20);
  s.close();
});

// Runs `code` (ESM) in n parallel child processes against one store dir.
const runChildren = (n, code, dir) =>
  Promise.all(
    Array.from({ length: n }, (_, i) => new Promise((resolve) => {
      const p = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, ABSOLUTE_HOME: dir, CHILD: String(i) } });
      let err = '';
      p.stderr.on('data', (d) => (err += d));
      p.on('close', (c) => resolve({ c, err }));
    })),
  );
const STORE_URL = JSON.stringify(new URL('../lib/absolute-store.mjs', import.meta.url).href);

test('loadKey refuses to create a new key when a database already exists', async () => {
  const dir = await tmp();
  (await openStore(dir)).close();
  const { rm } = await import('node:fs/promises');
  await rm(join(dir, 'key'));
  await assert.rejects(loadKey(dir), (e) => e.message.includes(join(dir, 'key')) && e.message.includes('db.sqlite'));
  await assert.rejects(openStore(dir), /db\.sqlite/);
  assert.equal(await readKey(dir), null, 'no replacement key was written');
});

test('first-run key creation races between processes never trip the missing-key guard', async () => {
  const dir = await tmp();
  const code = `import { openStore } from ${STORE_URL};
    const s = await openStore(process.env.ABSOLUTE_HOME); s.add('s' + process.env.CHILD, { content: 'x', cwd: '/p' }); s.close();`;
  const res = await runChildren(10, code, dir);
  assert.deepEqual(res.filter((r) => r.c !== 0).map((r) => r.err.split('\n')[0]), []);
});

test('a corrupt row is skipped and counted; a wrong key (all rows fail) stays loud', async () => {
  const dir = await tmp();
  const s = await openStore(dir);
  s.add('s1', { content: 'bueno-1', cwd: '/p' });
  s.add('s1', { content: 'malo', cwd: '/p' });
  s.add('s1', { content: 'bueno-2 con sqlite', cwd: '/p' });
  assert.equal(s.skipped(), 0);
  const raw = new DatabaseSync(join(dir, 'db.sqlite'));
  const { table_name } = raw.prepare('SELECT table_name FROM sessions').get();
  raw.prepare(`UPDATE ${table_name} SET content = zeroblob(64) WHERE id = 2`).run();
  assert.deepEqual(s.list('s1').map((r) => r.content), ['bueno-1', 'bueno-2 con sqlite']);
  assert.equal(s.skipped(), 1);
  assert.deepEqual(s.search('sqlite').map((r) => r.content), ['bueno-2 con sqlite']);
  assert.deepEqual(s.latest('/p', { limit: 5 }).map((r) => r.content).sort(), ['bueno-1', 'bueno-2 con sqlite']);
  raw.prepare(`UPDATE ${table_name} SET content = zeroblob(64)`).run();
  assert.throws(() => s.list('s1'));
  assert.throws(() => s.search('x'));
  raw.close();
  s.close();
});

test('tx commits on success and rolls back everything on throw', async () => {
  const s = await openStore(await tmp());
  assert.equal(s.tx(() => { s.add('s1', { content: 'a', cwd: '/p' }); return 7; }), 7);
  assert.throws(() => s.tx(() => { s.add('s1', { content: 'b', cwd: '/p' }); s.add('s2', { content: 'c', cwd: '/p' }); throw new Error('boom'); }), /boom/);
  assert.deepEqual(s.list('s1').map((r) => r.content), ['a']);
  assert.deepEqual(s.sessions({ cwd: '/p' }).map((x) => x.session_id), ['s1']);
  s.add('s1', { content: 'd', cwd: '/p' }); // the connection is usable after a rollback
  assert.equal(s.list('s1').length, 2);
});

test('20 processes creating the same session do not collide on UNIQUE(session_id)', async () => {
  const dir = await tmp();
  (await openStore(dir)).close();
  const code = `import { openStore } from ${STORE_URL};
    const s = await openStore(process.env.ABSOLUTE_HOME);
    s.ensureSession('same', '/p');
    s.add('same', { content: 'x' + process.env.CHILD, cwd: '/p' });
    s.close();`;
  const res = await runChildren(20, code, dir);
  assert.deepEqual(res.filter((r) => r.c !== 0).map((r) => r.err.split('\n')[0]), []);
  const s = await openStore(dir);
  assert.equal(s.sessions({ cwd: '/p', limit: 100 }).length, 1);
  assert.equal(s.list('same', { limit: 100 }).length, 20);
  s.close();
});

test('session meta round-trips, is per key and per session, and survives reopen', async () => {
  const dir = await tmp();
  const s = await openStore(dir);
  assert.equal(s.getMeta('s1', 'fb'), null);
  s.setMeta('s1', 'fb', 'abc', '/p');
  s.setMeta('s1', 'other', 'z');
  s.setMeta('s1', 'fb', 'def');
  assert.deepEqual([s.getMeta('s1', 'fb'), s.getMeta('s1', 'other'), s.getMeta('s2', 'fb')], ['def', 'z', null]);
  assert.equal(s.latestSession('/p'), 's1');
  s.close();
  const again = await openStore(dir);
  assert.equal(again.getMeta('s1', 'fb'), 'def');
  assert.throws(() => again.setMeta('s1', 'bad key!', 'x'));
  again.close();
});

test('a database created with the old schema (no meta column) is migrated and keeps working', async () => {
  const dir = await tmp();
  const key = await loadKey(dir);
  const table = `s_${cwdHash('old')}`;
  const raw = new DatabaseSync(join(dir, 'db.sqlite'));
  raw.exec(`CREATE TABLE sessions (table_name TEXT PRIMARY KEY, session_id TEXT UNIQUE NOT NULL, cwd_hash TEXT NOT NULL, created INTEGER NOT NULL, cursor INTEGER NOT NULL DEFAULT 0)`);
  raw.exec(`CREATE TABLE ${table} (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, kind TEXT NOT NULL, role TEXT NOT NULL, content BLOB NOT NULL)`);
  raw.prepare('INSERT INTO sessions (table_name, session_id, cwd_hash, created, cursor) VALUES (?, ?, ?, ?, ?)').run(table, 'old', cwdHash('/p'), 1, 9);
  raw.prepare(`INSERT INTO ${table} (ts, kind, role, content) VALUES (1, 'message', 'user', ?)`).run(seal(key, 'viejo'));
  raw.close();
  for (let i = 0; i < 2; i++) { // second open: the migration is idempotent
    const s = await openStore(dir);
    assert.deepEqual([s.list('old')[0].content, s.cursor('old'), s.getMeta('old', 'fb')], ['viejo', 9, i ? 'v0' : null]);
    s.setMeta('old', 'fb', 'v' + i);
    assert.equal(s.getMeta('old', 'fb'), 'v' + i);
    s.close();
  }
});

test('a zero-length or truncated key file is rejected with a clear error naming path and size', async () => {
  for (const size of [0, 16]) {
    const dir = await tmp();
    (await openStore(dir)).close();
    await writeFile(join(dir, 'key'), Buffer.alloc(size));
    const bad = (e) => e.message.includes(join(dir, 'key')) && e.message.includes(`${size} bytes`) && /32/.test(e.message);
    await assert.rejects(readKey(dir), bad);
    await assert.rejects(loadKey(dir), bad);
    await assert.rejects(openStore(dir), bad);
    await assert.rejects(openStore(dir, { create: false }), bad);
  }
});

test('loadKey on a fresh dir never exposes a partially written key to concurrent readers', async () => {
  const dir = await tmp();
  const code = `import { loadKey } from ${JSON.stringify(new URL('../lib/absolute-crypto.mjs', import.meta.url).href)};
    const k = await loadKey(process.env.ABSOLUTE_HOME); if (k.length !== 32) throw new Error('len ' + k.length);`;
  const res = await runChildren(16, code, dir);
  assert.deepEqual(res.filter((r) => r.c !== 0).map((r) => r.err.split('\n').find((l) => /Error/.test(l))), []);
});

test('latest/search tally across the whole call: a lone corrupt row in one session is skipped, a swapped key still throws', async () => {
  const dir = await tmp();
  const s = await openStore(dir);
  s.add('old', { content: 'solo-malo', cwd: '/p', ts: 1 });
  s.add('new', { content: 'bueno-1', cwd: '/p', ts: 2 });
  s.add('new', { content: 'bueno-2', cwd: '/p', ts: 3 });
  const raw = new DatabaseSync(join(dir, 'db.sqlite'));
  const t = raw.prepare("SELECT table_name FROM sessions WHERE session_id = 'old'").get().table_name;
  raw.prepare(`UPDATE ${t} SET content = zeroblob(64)`).run();
  raw.close();
  assert.throws(() => s.list('old'), 'a direct list of the all-corrupt session keeps throwing');
  assert.deepEqual(s.latest('/p', { limit: 100 }).map((r) => r.content).sort(), ['bueno-1', 'bueno-2']);
  assert.deepEqual(s.search('bueno', { cwd: '/p' }).map((r) => r.content).sort(), ['bueno-1', 'bueno-2']);
  assert.ok(s.skipped() >= 1);
  s.close();
  await writeFile(join(dir, 'key'), Buffer.alloc(32, 7));
  const swapped = await openStore(dir);
  assert.throws(() => swapped.latest('/p', { limit: 100 }));
  assert.throws(() => swapped.search('bueno'));
  swapped.close();
});
