import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, cp, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { install } from '../setup/install.mjs';
import { doctor, formatReport, parseArgs } from '../setup/doctor.mjs';
import { openStore } from '../lib/absolute-store.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONNECTED = { status: 0, stdout: 'absolute-database: node /x/mcp/absolute-database.mjs - ✓ Connected\n', stderr: '' };

// Fake runner: never touches the real claude binary.
const fakeRun = (result = CONNECTED) => {
  const calls = [];
  const fn = (cmd, args) => (calls.push([cmd, args]), result);
  fn.calls = calls;
  return fn;
};

// Healthy install built by the real installer into temp dirs, with a fake runner.
async function healthy() {
  const dir = await mkdtemp(join(tmpdir(), 'abs-doctor-'));
  const fx = { dir, home: join(dir, 'home'), abs: join(dir, 'absolute-home') };
  await install({
    target: 'Claude Code', categories: ['agents', 'rules', 'skills', 'hooks', 'mcp'], home: fx.home, absoluteDir: fx.abs,
    contextLimit: 150000, reminderMinutes: 30, runCommand: fakeRun(), log: () => {},
  });
  fx.settings = join(fx.home, '.claude', 'settings.json');
  fx.run = (extra = {}) => doctor({ home: fx.home, absoluteDir: fx.abs, runCommand: fakeRun(), ...extra });
  return fx;
}
const by = (report, prefix) => report.checks.filter((c) => c.name.startsWith(prefix));
const editSettings = async (fx, fn) => writeFile(fx.settings, JSON.stringify(fn(JSON.parse(await readFile(fx.settings, 'utf8')))));
const clean = (fx) => rm(fx.dir, { recursive: true, force: true });

test('healthy install: no failures, 8 hooks ok, MCP and panel probes ok', async () => {
  const fx = await healthy();
  const r = await fx.run();
  assert.equal(r.ok, true, formatReport(r));
  assert.equal(r.checks.filter((c) => c.status === 'fail').length, 0);
  assert.equal(by(r, 'Hook ').filter((c) => c.status === 'ok').length, 8);
  for (const n of ['Node', 'Límite de contexto', 'MCP registrado', 'MCP handshake', 'Panel']) assert.equal(by(r, n)[0].status, 'ok', n);
  assert.match(by(r, 'MCP handshake')[0].detail, /9 herramientas/);
  assert.equal(by(r, 'Memoria')[0].status, 'warn'); // no memory yet
  assert.equal(by(r, 'Archivos agents')[0].status, 'ok');
  await clean(fx);
});

test('doctor runs "claude mcp list" through the injected runner only', async () => {
  const fx = await healthy();
  const run = fakeRun();
  await doctor({ home: fx.home, absoluteDir: fx.abs, runCommand: run });
  assert.deepEqual(run.calls, [['claude', ['mcp', 'list']]]);
  await clean(fx);
});

test('with memory: opens the db and decrypts a sample row', async () => {
  const fx = await healthy();
  const store = await openStore(fx.abs);
  store.add('s1', { content: 'hola', cwd: fx.dir });
  store.close();
  const r = await fx.run();
  assert.equal(r.ok, true, formatReport(r));
  assert.equal(by(r, 'Clave')[0].status, 'ok');
  assert.match(by(r, 'Base de datos')[0].detail, /descifra/);
  await clean(fx);
});

test('the secrets guard hook is expected: a missing guard script path fails', async () => {
  const fx = await healthy();
  await editSettings(fx, (s) => JSON.parse(JSON.stringify(s).replaceAll(`${repo}/hooks/absolute-guard.mjs`, '/nonexistent-clone/hooks/absolute-guard.mjs')));
  const r = await fx.run();
  assert.equal(r.ok, false);
  assert.deepEqual(by(r, 'Hook ').filter((c) => c.status === 'fail').map((c) => c.name), ['Hook UserPromptSubmit absolute-guard']);
  await clean(fx);
});

test('moved clone: a missing hook script path fails', async () => {
  const fx = await healthy();
  await editSettings(fx, (s) => JSON.parse(JSON.stringify(s).replaceAll(`${repo}/hooks/absolute-capture.mjs`, '/nonexistent-clone/hooks/absolute-capture.mjs')));
  const r = await fx.run();
  assert.equal(r.ok, false);
  const bad = by(r, 'Hook ').filter((c) => c.status === 'fail');
  assert.deepEqual(bad.map((c) => c.name).sort(), ['Hook Stop absolute-capture', 'Hook UserPromptSubmit absolute-capture']);
  assert.match(bad[0].detail, /\/nonexistent-clone\//);
  await clean(fx);
});

test('a hook event missing from settings fails', async () => {
  const fx = await healthy();
  await editSettings(fx, (s) => (delete s.hooks.PostCompact, s));
  const r = await fx.run();
  assert.equal(r.ok, false);
  assert.equal(by(r, 'Hook PostCompact')[0].status, 'fail');
  await clean(fx);
});

test('missing env limit is a warning, not a failure; a too-low limit fails', async () => {
  const fx = await healthy();
  await editSettings(fx, (s) => (delete s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, s));
  let r = await fx.run();
  assert.equal(by(r, 'Límite de contexto')[0].status, 'warn');
  assert.equal(r.ok, true);
  await editSettings(fx, (s) => ((s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = '5000'), s));
  r = await fx.run();
  assert.equal(by(r, 'Límite de contexto')[0].status, 'fail');
  assert.equal(r.ok, false);
  await clean(fx);
});

test('unreadable settings JSON fails', async () => {
  const fx = await healthy();
  await writeFile(fx.settings, '{ broken');
  const r = await fx.run();
  assert.equal(r.ok, false);
  assert.equal(by(r, 'Archivo de hooks')[0].status, 'fail');
  assert.match(by(r, 'Archivo de hooks')[0].detail, /JSON inválido/);
  await clean(fx);
});

test('key with mode 0644 fails', async () => {
  const fx = await healthy();
  const store = await openStore(fx.abs);
  store.add('s1', { content: 'x', cwd: fx.dir });
  store.close();
  await chmod(join(fx.abs, 'key'), 0o644);
  const r = await fx.run();
  assert.equal(r.ok, false);
  assert.match(by(r, 'Clave')[0].detail, /644/);
  await clean(fx);
});

test('key missing while the db exists fails', async () => {
  const fx = await healthy();
  const store = await openStore(fx.abs);
  store.add('s1', { content: 'x', cwd: fx.dir });
  store.close();
  await rm(join(fx.abs, 'key'));
  const r = await fx.run();
  assert.equal(r.ok, false);
  assert.equal(by(r, 'Clave')[0].status, 'fail');
  await clean(fx);
});

test('wrong key: the sample row does not decrypt and fails', async () => {
  const fx = await healthy();
  const store = await openStore(fx.abs);
  store.add('s1', { content: 'x', cwd: fx.dir });
  store.close();
  await writeFile(join(fx.abs, 'key'), Buffer.alloc(32, 7), { mode: 0o600 });
  const r = await fx.run();
  assert.equal(r.ok, false);
  assert.equal(by(r, 'Memoria')[0].status, 'fail');
  await clean(fx);
});

test('invalid config.json fails', async () => {
  const fx = await healthy();
  await writeFile(join(fx.abs, 'config.json'), JSON.stringify({ contextLimit: 5, reminderMinutes: 30 }));
  const r = await fx.run();
  assert.equal(by(r, 'config.json')[0].status, 'fail');
  await clean(fx);
});

test('MCP absent from the list fails; registered but not connected fails; no binary or runner failure only warns', async () => {
  const fx = await healthy();
  let r = await fx.run({ runCommand: fakeRun({ status: 0, stdout: 'other: node y - ✓ Connected\n', stderr: '' }) });
  assert.equal(by(r, 'MCP registrado')[0].status, 'fail', 'the binary ran fine but the server is not listed');
  assert.equal(r.ok, false);
  r = await fx.run({ runCommand: fakeRun({ status: 0, stdout: 'absolute-database: node x - ✗ Failed to connect\n', stderr: '' }) });
  assert.equal(by(r, 'MCP registrado')[0].status, 'fail');
  assert.equal(r.ok, false);
  r = await fx.run({ runCommand: fakeRun({ status: null, error: Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' }) }) });
  assert.equal(by(r, 'MCP registrado')[0].status, 'warn');
  assert.equal(r.ok, true);
  r = await fx.run({ runCommand: fakeRun({ status: 1, stdout: '', stderr: 'boom' }) });
  assert.equal(by(r, 'MCP registrado')[0].status, 'warn');
  assert.equal(r.ok, true);
  await clean(fx);
});

test('MCP handshake fails when the server script is missing from the clone', async () => {
  const fx = await healthy();
  const fake = join(fx.dir, 'fake-root');
  await cp(join(repo, 'web'), join(fake, 'web'), { recursive: true });
  await cp(join(repo, 'lib'), join(fake, 'lib'), { recursive: true });
  const r = await fx.run({ root: fake });
  assert.equal(by(r, 'MCP handshake')[0].status, 'fail');
  assert.equal(by(r, 'Panel')[0].status, 'ok');
  await clean(fx);
});

test('codex: reads .codex/hooks.json and skips the claude-only checks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-doctor-'));
  const home = join(dir, 'home');
  const abs = join(dir, 'absolute-home');
  await install({ target: 'Codex', categories: ['agents', 'hooks', 'mcp'], home, absoluteDir: abs, runCommand: fakeRun(), log: () => {} });
  const run = fakeRun();
  const r = await doctor({ cli: 'codex', home, absoluteDir: abs, runCommand: run });
  assert.equal(r.ok, true, formatReport(r));
  assert.equal(by(r, 'Hook ').filter((c) => c.status === 'ok').length, 8);
  assert.equal(by(r, 'Límite de contexto').length, 0);
  assert.equal(run.calls.length, 0);
  await rm(dir, { recursive: true, force: true });
});

test('doctor does not create the data dir (read-only on a bare home)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-doctor-'));
  const abs = join(dir, 'never');
  const r = await doctor({ home: join(dir, 'home'), absoluteDir: abs, runCommand: fakeRun() });
  assert.equal(r.ok, false); // hooks file missing
  assert.equal(by(r, 'Carpeta de datos')[0].status, 'warn');
  assert.equal((await import('node:fs')).existsSync(abs), false);
  await rm(dir, { recursive: true, force: true });
});

test('--json output parses and matches the report; text lines are OK/AVISO/FALLA', async () => {
  const fx = await healthy();
  const r = await fx.run();
  const parsed = JSON.parse(JSON.stringify(r, null, 2));
  assert.equal(parsed.ok, r.ok);
  assert.ok(parsed.checks.every((c) => ['ok', 'warn', 'fail'].includes(c.status) && typeof c.name === 'string'));
  const text = formatReport(r);
  assert.match(text, /^OK +Node: /m);
  assert.match(text, /^AVISO +Memoria: /m);
  await clean(fx);
});

test('parseArgs: defaults, flags and errors', () => {
  assert.deepEqual({ ...parseArgs([]), home: 'h' }, { cli: 'claude', home: 'h', json: false });
  const a = parseArgs(['--cli', 'codex', '--home', '/tmp/h', '--json']);
  assert.deepEqual(a, { cli: 'codex', home: '/tmp/h', json: true });
  assert.throws(() => parseArgs(['--cli', 'vim']), /claude o codex/);
  assert.throws(() => parseArgs(['--home']), /Falta el valor/);
  assert.throws(() => parseArgs(['--nope']), /Argumento desconocido/);
});

test('memory check is read-only: a 0644 old-schema database is neither chmodded nor migrated', async () => {
  const fx = await healthy();
  const store = await openStore(fx.abs);
  store.add('s1', { content: 'hola', cwd: '/p' });
  store.close();
  const dbPath = join(fx.abs, 'db.sqlite');
  const raw = new DatabaseSync(dbPath);
  raw.exec('ALTER TABLE sessions DROP COLUMN meta');
  raw.close();
  await chmod(dbPath, 0o644);
  const r = await fx.run();
  const db = by(r, 'Base de datos')[0];
  assert.equal(db.status, 'ok', db.detail);
  assert.equal((await stat(dbPath)).mode & 0o777, 0o644);
  const after = new DatabaseSync(dbPath, { readOnly: true });
  assert.equal(after.prepare('PRAGMA table_info(sessions)').all().some((c) => c.name === 'meta'), false);
  after.close();
  await clean(fx);
});
