import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, stat, utimes, writeFile, mkdir } from 'node:fs/promises';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPanel, ensurePanel } from '../web/absolute-panel.mjs';
import { addTask, listTasks } from '../lib/absolute-tasks.mjs';
import { cwdHash, openStore } from '../lib/absolute-store.mjs';

const CWD = '/proj/demo';
const TOKEN = 'tok-' + 'a'.repeat(40);
const SECRET = 'TITULO-<b>SECRETO</b>';

// Temp ABSOLUTE_HOME with two tasks; never the real home.
async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'abs-panel-'));
  const store = await openStore(dir);
  addTask(store, { cwd: CWD, sessionId: 's1', title: SECRET, agent: 'absolute-fullstack', doneWhen: 'test verde' });
  addTask(store, { cwd: CWD, sessionId: 's1', title: 'dos', depends: ['T1'] });
  store.close();
  return dir;
}

// Raw http so Host/Origin can be forged (fetch forbids it).
const call = (panel, { method = 'GET', path = '/', headers = {}, body } = {}) =>
  new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: panel.port, method, path, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', fail);
    req.end(body);
  });
const api = (panel, path, extra = {}) => call(panel, { path, headers: { 'x-absolute-token': TOKEN, ...extra } });
const post = (panel, id, payload, headers = {}) =>
  call(panel, {
    method: 'POST',
    path: `/api/tasks/${id}`,
    headers: { 'x-absolute-token': TOKEN, 'content-type': 'application/json', ...headers },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });

async function withPanel(fn, opts = {}) {
  const dir = await setup();
  const panel = await createPanel({ dir, cwd: CWD, token: TOKEN, ...opts });
  try {
    await fn(panel, dir);
  } finally {
    await panel.close();
  }
}

test('the page needs the token and carries no task text', () =>
  withPanel(async (panel) => {
    assert.equal((await call(panel, { path: '/' })).status, 403);
    assert.equal((await call(panel, { path: '/?t=mal' })).status, 403);
    const ok = await call(panel, { path: `/?t=${TOKEN}` });
    assert.equal(ok.status, 200);
    assert.match(ok.headers['content-type'], /text\/html/);
    assert.ok(!ok.body.includes('SECRETO') && !ok.body.includes(TOKEN));
    assert.ok(!ok.body.includes('innerHTML'));
    assert.ok(ok.body.includes('Sin tareas todavía. Se dibujan aquí a medida que se guardan.'));
  }));

test('/health is open, other routes and methods are 404, the API needs the token header', () =>
  withPanel(async (panel) => {
    const h = await call(panel, { path: '/health' });
    assert.deepEqual([h.status, JSON.parse(h.body)], [200, { ok: true }]);
    assert.equal((await call(panel, { path: '/nada' })).status, 404);
    assert.equal((await call(panel, { method: 'DELETE', path: '/api/tasks' })).status, 404);
    assert.equal((await call(panel, { path: '/api/tasks' })).status, 403);
    assert.equal((await call(panel, { path: '/api/tasks', headers: { 'x-absolute-token': 'x' } })).status, 403);
    assert.equal((await post(panel, 'T1', { status: 'done' }, { 'x-absolute-token': 'mal' })).status, 403);
  }));

test('a wrong Host header is rejected (DNS rebinding), localhost:<port> is accepted', () =>
  withPanel(async (panel) => {
    assert.equal((await api(panel, '/api/tasks', { host: 'evil.example' })).status, 403);
    assert.equal((await api(panel, '/api/tasks', { host: '127.0.0.1:1' })).status, 403);
    assert.equal((await call(panel, { path: '/health', headers: { host: 'evil.example' } })).status, 403);
    assert.equal((await api(panel, '/api/tasks', { host: `localhost:${panel.port}` })).status, 200);
  }));

test('GET /api/tasks returns the tasks saved through lib/absolute-tasks, with summary and a stable version', () =>
  withPanel(async (panel) => {
    const a = JSON.parse((await api(panel, '/api/tasks')).body);
    assert.equal(a.project, 'demo');
    assert.deepEqual(a.tasks.map((t) => [t.id, t.title, t.status]), [['T1', SECRET, 'pending'], ['T2', 'dos', 'pending']]);
    assert.deepEqual(a.summary, { total: 2, pending: 2, in_progress: 0, done: 0, blocked: 0 });
    assert.deepEqual(JSON.parse((await api(panel, '/api/tasks')).body).version, a.version);
  }));

test('POST updates a task, a following GET shows it and the version changes', () =>
  withPanel(async (panel, dir) => {
    const before = JSON.parse((await api(panel, '/api/tasks')).body).version;
    const r = await post(panel, 'T1', { status: 'done', note: 'listo' });
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.body).task.status, 'done');
    const after = JSON.parse((await api(panel, '/api/tasks')).body);
    assert.deepEqual([after.tasks[0].status, after.tasks[0].note, after.summary.done], ['done', 'listo', 1]);
    assert.notEqual(after.version, before);
    const store = await openStore(dir);
    assert.equal(listTasks(store, { cwd: CWD })[0].status, 'done');
    store.close();
  }));

test('POST rejects an unknown task, a bad status and invalid JSON with 400 {error}', () =>
  withPanel(async (panel) => {
    for (const [id, body] of [['T99', { status: 'done' }], ['T1', { status: 'listo' }], ['T1', '{no json'], ['T1', '[1]']]) {
      const r = await post(panel, id, body);
      assert.equal(r.status, 400, `${id} ${JSON.stringify(body)}`);
      assert.equal(typeof JSON.parse(r.body).error, 'string');
    }
  }));

test('POST needs a safe Origin, application/json and a body of at most 4 KB', () =>
  withPanel(async (panel) => {
    assert.equal((await post(panel, 'T1', { status: 'done' }, { origin: 'http://evil.example' })).status, 403);
    assert.equal((await post(panel, 'T1', { status: 'done' }, { origin: `http://127.0.0.1:${panel.port}` })).status, 200);
    assert.equal((await post(panel, 'T1', { status: 'done' }, { origin: `http://localhost:${panel.port}` })).status, 200);
    assert.equal((await post(panel, 'T1', { status: 'done' }, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await call(panel, { method: 'POST', path: '/api/tasks/T1', headers: { 'x-absolute-token': TOKEN }, body: '{}' })).status, 415);
    const big = await post(panel, 'T1', { status: 'done', note: 'x'.repeat(5000) });
    assert.equal(big.status, 413);
    const chunked = await call(panel, { method: 'POST', path: '/api/tasks/T1', headers: { 'x-absolute-token': TOKEN, 'content-type': 'application/json', 'transfer-encoding': 'chunked' }, body: JSON.stringify({ note: 'x'.repeat(5000) }) });
    assert.equal(chunked.status, 413);
  }));

test('every response carries the security headers, a per-response nonce and no CORS', () =>
  withPanel(async (panel) => {
    const nonces = new Set();
    for (const res of [await call(panel, { path: `/?t=${TOKEN}` }), await call(panel, { path: `/?t=${TOKEN}` }), await api(panel, '/api/tasks'), await call(panel, { path: '/health' }), await call(panel, { path: '/' }), await call(panel, { path: '/nada' })]) {
      const h = res.headers;
      assert.equal(h['cache-control'], 'no-store');
      assert.equal(h['x-content-type-options'], 'nosniff');
      assert.equal(h['referrer-policy'], 'no-referrer');
      assert.ok(!Object.keys(h).some((k) => k.startsWith('access-control-')));
      const csp = h['content-security-policy'];
      const m = /^default-src 'none'; script-src 'nonce-([^']+)'; style-src 'nonce-\1'; connect-src 'self'$/.exec(csp);
      assert.ok(m, csp);
      nonces.add(m[1]);
    }
    assert.ok(nonces.size > 1);
    const page = await call(panel, { path: `/?t=${TOKEN}` });
    const n = /script-src 'nonce-([^']+)'/.exec(page.headers['content-security-policy'])[1];
    assert.ok(page.body.includes(`<script nonce="${n}">`) && page.body.includes(`<style nonce="${n}">`));
  }));

test('it listens on 127.0.0.1 only and writes its state file with mode 0600', () =>
  withPanel(async (panel, dir) => {
    assert.equal(panel.server.address().address, '127.0.0.1');
    const file = join(dir, 'panel', `${cwdHash(CWD)}.json`);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.equal((await stat(join(dir, 'panel'))).mode & 0o777, 0o700);
    const s = JSON.parse(await readFile(file, 'utf8'));
    assert.deepEqual([s.pid, s.port, s.token, s.cwd], [process.pid, panel.port, TOKEN, CWD]);
    assert.equal(panel.url, `http://127.0.0.1:${panel.port}/?t=${TOKEN}`);
    await panel.close();
    await assert.rejects(stat(file), { code: 'ENOENT' });
  }));

test('without a database the API answers an empty list and POST answers 400', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-panel-empty-'));
  const panel = await createPanel({ dir, cwd: CWD, token: TOKEN });
  try {
    const d = JSON.parse((await api(panel, '/api/tasks')).body);
    assert.deepEqual([d.tasks, d.summary.total], [[], 0]);
    assert.equal((await post(panel, 'T1', { status: 'done' })).status, 400);
    await assert.rejects(stat(join(dir, 'db.sqlite')), { code: 'ENOENT' });
  } finally {
    await panel.close();
  }
});

test('it closes by itself after idleMs without requests, and authenticated requests keep it alive', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-panel-idle-'));
  const panel = await createPanel({ dir, cwd: CWD, token: TOKEN, idleMs: 300 });
  let closed = false;
  panel.server.on('close', () => (closed = true));
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 120));
    assert.equal((await api(panel, '/api/tasks')).status, 200);
  }
  assert.equal(closed, false);
  await new Promise((r) => panel.server.once('close', r));
  assert.equal(closed, true);
  await assert.rejects(stat(join(dir, 'panel', `${cwdHash(CWD)}.json`)), { code: 'ENOENT' });
});

test('ensurePanel reuses a live panel and never spawns', async () => {
  const dir = await setup();
  const panel = await createPanel({ dir, cwd: CWD, token: TOKEN });
  try {
    const spawnFn = () => assert.fail('no debe lanzar otro panel');
    const r = await ensurePanel({ cwd: CWD, dir, spawnFn });
    assert.deepEqual([r.reused, r.port, r.url], [true, panel.port, panel.url]);
  } finally {
    await panel.close();
  }
});

test('ensurePanel replaces a stale state file, spawns once and fails when nothing comes up', async () => {
  const dir = await setup();
  const file = join(dir, 'panel', `${cwdHash(CWD)}.json`);
  await mkdir(join(dir, 'panel'), { recursive: true });
  await writeFile(file, JSON.stringify({ pid: 2 ** 22 + 12345, port: 9, token: 'viejo', cwd: CWD }));
  const calls = [];
  const spawnFn = (...args) => (calls.push(args), { unref() {} });
  await assert.rejects(ensurePanel({ cwd: CWD, dir, spawnFn, timeoutMs: 200 }), /no arrancó/);
  assert.equal(calls.length, 1);
  const [cmd, argv, opts] = calls[0];
  assert.equal(cmd, process.execPath);
  assert.ok(argv[0].endsWith('web/absolute-panel.mjs'));
  assert.equal(opts.detached, true);
  assert.equal(opts.stdio, 'ignore');
  assert.equal(opts.env.ABSOLUTE_HOME, dir);
  assert.equal(opts.env.ABSOLUTE_PANEL_CWD, CWD);
  assert.match(opts.env.ABSOLUTE_PANEL_TOKEN, /^[0-9a-f]{48}$/);
  await assert.rejects(stat(file), { code: 'ENOENT' });
});

test('a really spawned detached panel serves the tasks and is cleaned up', async () => {
  const dir = await setup();
  let pid;
  try {
    const r = await ensurePanel({ cwd: CWD, dir, timeoutMs: 8000 });
    const state = JSON.parse(await readFile(join(dir, 'panel', `${cwdHash(CWD)}.json`), 'utf8'));
    pid = state.pid;
    assert.notEqual(pid, process.pid);
    assert.equal(r.reused, false);
    assert.match(r.url, /^http:\/\/127\.0\.0\.1:\d+\/\?t=[0-9a-f]{48}$/);
    const token = new URL(r.url).searchParams.get('t');
    const res = await fetch(`http://127.0.0.1:${r.port}/api/tasks`, { headers: { 'x-absolute-token': token } });
    assert.deepEqual((await res.json()).tasks.map((t) => t.id), ['T1', 'T2']);
    assert.equal((await fetch(`http://127.0.0.1:${r.port}/api/tasks`)).status, 403);
    assert.equal((await ensurePanel({ cwd: CWD, dir })).reused, true);
  } finally {
    if (pid) process.kill(pid, 'SIGTERM');
  }
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PANEL_SCRIPT = fileURLToPath(new URL('../web/absolute-panel.mjs', import.meta.url));

// Panel children of one temp ABSOLUTE_HOME, found through /proc/<pid>/environ (the argv carries nothing to match).
async function panelPids(dir) {
  const out = [];
  for (const p of await readdir('/proc')) {
    if (!/^\d+$/.test(p)) continue;
    try {
      const env = await readFile(`/proc/${p}/environ`, 'utf8');
      if (`\0${env}`.includes(`\0ABSOLUTE_HOME=${dir}\0`)) out.push(Number(p));
    } catch {}
  }
  return out;
}

async function killPanels(dir) {
  for (const pid of await panelPids(dir)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {}
  }
  for (let i = 0; i < 60 && (await panelPids(dir)).length; i++) await sleep(50);
}

test('parallel ensurePanel calls for one cwd start exactly one panel and agree on the url', { skip: !existsSync('/proc') }, async () => {
  const dir = await setup();
  try {
    const rs = await Promise.all(Array.from({ length: 5 }, () => ensurePanel({ cwd: CWD, dir, timeoutMs: 8000 })));
    assert.equal(new Set(rs.map((r) => r.url)).size, 1, 'todas deben devolver la misma url');
    assert.equal(rs.filter((r) => !r.reused).length, 1);
    await sleep(400);
    assert.equal((await panelPids(dir)).length, 1, 'un único proceso de panel');
  } finally {
    await killPanels(dir);
  }
  assert.deepEqual(await panelPids(dir), []);
  await assert.rejects(stat(join(dir, 'panel', `${cwdHash(CWD)}.lock`)), { code: 'ENOENT' });
});

test('a panel child that finds a live panel for its cwd exits at once and leaves the state alone', async () => {
  const dir = await setup();
  const panel = await createPanel({ dir, cwd: CWD, token: TOKEN });
  const file = join(dir, 'panel', `${cwdHash(CWD)}.json`);
  const before = await readFile(file, 'utf8');
  const env = { ...process.env, ABSOLUTE_HOME: dir, ABSOLUTE_PANEL_CWD: CWD, ABSOLUTE_PANEL_TOKEN: 'otro-' + 'b'.repeat(40) };
  const child = spawn(process.execPath, [PANEL_SCRIPT], { stdio: 'ignore', env });
  try {
    const code = await Promise.race([once(child, 'exit').then(([c]) => c), sleep(4000).then(() => 'timeout')]);
    assert.equal(code, 0);
    assert.equal(await readFile(file, 'utf8'), before);
  } finally {
    child.kill('SIGKILL');
    await panel.close();
  }
});

test('ensurePanel clears a stale lock (too old, or its holder is dead) and releases the lock it takes', async () => {
  for (const kind of ['old', 'dead']) {
    const dir = await setup();
    const lock = join(dir, 'panel', `${cwdHash(CWD)}.lock`);
    await mkdir(join(dir, 'panel'), { recursive: true });
    await writeFile(lock, kind === 'old' ? String(process.pid) : String(2 ** 22 + 12345));
    if (kind === 'old') {
      const t = new Date(Date.now() - 20_000);
      await utimes(lock, t, t);
    }
    const calls = [];
    const spawnFn = (...a) => (calls.push(a), { unref() {} });
    await assert.rejects(ensurePanel({ cwd: CWD, dir, spawnFn, timeoutMs: 200 }), /no arrancó/, kind);
    assert.equal(calls.length, 1, kind);
    await assert.rejects(stat(lock), { code: 'ENOENT' }, kind);
  }
});

test('ensurePanel waits, bounded, behind a live fresh lock and never spawns or steals it', async () => {
  const dir = await setup();
  const lock = join(dir, 'panel', `${cwdHash(CWD)}.lock`);
  await mkdir(join(dir, 'panel'), { recursive: true });
  await writeFile(lock, String(process.pid));
  const spawnFn = () => assert.fail('no debe lanzar mientras otro sostiene el candado');
  await assert.rejects(ensurePanel({ cwd: CWD, dir, spawnFn, timeoutMs: 150 }), /no arrancó/);
  assert.equal(await readFile(lock, 'utf8'), String(process.pid));
});

test('unauthenticated requests (/health, 403) do not keep the panel alive; authenticated ones do', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-panel-idle2-'));
  const panel = await createPanel({ dir, cwd: CWD, token: TOKEN, idleMs: 300 });
  let closed = false;
  panel.server.on('close', () => (closed = true));
  const t0 = Date.now();
  while (!closed && Date.now() - t0 < 2500) {
    await call(panel, { path: '/health' }).catch(() => {});
    await call(panel, { path: '/api/tasks' }).catch(() => {});
    await sleep(60);
  }
  assert.equal(closed, true, 'sondear /health y 403 no debe mantenerlo vivo');
  assert.ok(Date.now() - t0 < 1500, `tardó ${Date.now() - t0} ms`);

  const alive = await createPanel({ dir, cwd: CWD, token: TOKEN, idleMs: 300 });
  try {
    for (let i = 0; i < 8; i++) {
      await sleep(100);
      assert.equal((await api(alive, '/api/tasks')).status, 200);
    }
  } finally {
    await alive.close();
  }
});

test('POST validates body types: status must be text, note text or null; bad notes are never stored', () =>
  withPanel(async (panel) => {
    for (const body of [{ status: 5 }, { status: ['done'] }, {}, { status: 'done', note: { a: 1 } }, { status: 'done', note: [1, 2] }, { status: 'done', note: 7 }, { status: 'done', note: true }]) {
      const r = await post(panel, 'T1', body);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.equal(typeof JSON.parse(r.body).error, 'string');
    }
    const t = (await api(panel, '/api/tasks').then((r) => JSON.parse(r.body))).tasks[0];
    assert.deepEqual([t.status, t.note], ['pending', '']);
    assert.equal((await post(panel, 'T1', { status: 'in_progress', note: 'hola' })).status, 200);
    const kept = JSON.parse((await post(panel, 'T1', { status: 'done', note: null })).body).task;
    assert.deepEqual([kept.status, kept.note], ['done', 'hola']);
    const kept2 = JSON.parse((await post(panel, 'T1', { status: 'pending' })).body).task;
    assert.equal(kept2.note, 'hola');
  }));

// --- client script, executed in a vm sandbox with a hand-made DOM ---
function makeDom() {
  const byId = {};
  const innerHtmlWrites = [];
  const make = (tag) => {
    const e = {
      tag, className: '', children: [], attrs: {}, style: {}, listeners: {}, hidden: false, disabled: false, _text: '',
      appendChild(c) { this.children.push(c); return c; },
      replaceChildren(...c) { this.children = c; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
    };
    Object.defineProperty(e, 'textContent', { get() { return this._text; }, set(v) { this._text = String(v); this.children = []; } });
    Object.defineProperty(e, 'innerHTML', { set(v) { innerHtmlWrites.push(v); }, get() { return ''; } });
    return e;
  };
  for (const id of ['proj', 'bar', 'fill', 'prog', 'banner', 'list', 'empty']) byId[id] = make(id === 'list' ? 'ul' : 'div');
  byId.banner.hidden = true;
  const document = { title: '', getElementById: (id) => byId[id], createElement: make, createTextNode: (t) => ({ tag: '#text', _text: String(t), get textContent() { return this._text; }, children: [] }) };
  return { document, byId, innerHtmlWrites };
}
const textOf = (n) => (n.children.length ? n.children.map(textOf).join('') : n.textContent);
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

test('the page script builds the list with textContent only, updates on a second poll and shows the connection-lost banner', () =>
  withPanel(async (panel) => {
    const html = (await call(panel, { path: `/?t=${TOKEN}` })).body;
    const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)[1];
    assert.ok(!script.includes('innerHTML') && !script.includes('outerHTML') && !script.includes('insertAdjacentHTML') && !script.includes('document.write'));

    const task = (id, title, status, extra = {}) => ({ id, title, status, flow: 'feat', agent: '', depends: [], doneWhen: '', note: '', ...extra });
    let tasks = [task('T1', SECRET, 'pending', { doneWhen: 'test verde' }), task('T2', 'dos', 'pending', { depends: ['T1'] })];
    const sum = (ts) => ({ total: ts.length, pending: ts.filter((t) => t.status === 'pending').length, in_progress: 0, done: ts.filter((t) => t.status === 'done').length, blocked: 0 });
    let fail = false;
    const calls = [];
    const fetch = async (path, opt = {}) => {
      calls.push([path, opt]);
      if (fail) throw new TypeError('fetch failed');
      const data = opt.method === 'POST' ? { task: {} } : { project: 'demo', tasks, summary: sum(tasks), version: JSON.stringify(tasks).length + ':' + tasks.map((t) => t.status).join() };
      return { ok: true, status: 200, json: async () => data };
    };
    const timers = [];
    const dom = makeDom();
    const sandbox = { document: dom.document, location: { search: `?t=${TOKEN}` }, URLSearchParams, fetch, encodeURIComponent, setTimeout: (fn) => timers.push(fn), JSON, Promise };
    vm.runInNewContext(script, sandbox);
    await flush();

    const { list, banner, prog, empty, fill } = dom.byId;
    assert.equal(list.children.length, 2);
    assert.equal(list.children[0].children[0].children[1].textContent, SECRET, 'el título entra tal cual, como texto');
    assert.ok(textOf(list.children[1]).includes('depende de T1 (abierta)'));
    assert.ok(textOf(list.children[0]).includes('HECHO CUANDO: test verde'));
    assert.deepEqual([prog.textContent, empty.hidden, banner.hidden], ['0/2 hechas', true, true]);
    assert.equal(calls[0][1].headers['x-absolute-token'], TOKEN);

    tasks = [task('T1', SECRET, 'done', { note: 'listo' }), task('T2', 'dos', 'pending', { depends: ['T1'] }), task('T3', 'tres', 'pending')];
    timers.shift()();
    await flush();
    assert.equal(list.children.length, 3);
    assert.deepEqual([prog.textContent, fill.style.width], ['1/3 hechas', '33%']);
    assert.ok(textOf(list.children[0]).includes('Nota: listo'));
    assert.ok(textOf(list.children[1]).includes('depende de T1'));
    assert.ok(!textOf(list.children[1]).includes('(abierta)'));

    const btn = list.children[1].children.at(-1).children[0];
    btn.listeners.click();
    await flush();
    const posted = calls.find(([p]) => p === '/api/tasks/T2');
    assert.deepEqual([posted[1].method, JSON.parse(posted[1].body).status], ['POST', 'in_progress']);

    fail = true;
    timers.shift()();
    await flush();
    assert.equal(banner.hidden, false);
    assert.match(banner.textContent, /Conexión perdida/);
    fail = false;
    timers.shift()();
    await flush();
    assert.equal(banner.hidden, true);
    assert.deepEqual(dom.innerHtmlWrites, []);
  }));

test('legacy Spanish rows are served as English statuses; POST accepts legacy status input; the page client uses English keys', () =>
  withPanel(async (panel, dir) => {
    const store = await openStore(dir);
    for (const [id, status] of [['T7', 'hecha'], ['T8', 'en_curso']]) {
      store.add('old', { kind: 'task', role: 'assistant', cwd: CWD, content: JSON.stringify({ id, title: `vieja ${id}`, flow: 'feat', agent: '', depends: [], doneWhen: '', status, note: 'nota' }) });
    }
    store.close();
    const a = JSON.parse((await api(panel, '/api/tasks')).body);
    assert.deepEqual(a.tasks.filter((t) => t.id > 'T6').map((t) => [t.id, t.title, t.status, t.note]), [['T7', 'vieja T7', 'done', 'nota'], ['T8', 'vieja T8', 'in_progress', 'nota']]);
    assert.deepEqual(a.summary, { total: 4, pending: 2, in_progress: 1, done: 1, blocked: 0 });
    const r = await post(panel, 'T1', { status: 'bloqueada' });
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.body).task.status, 'blocked');
    const html = (await call(panel, { path: `/?t=${TOKEN}` })).body;
    for (const old of ['en_curso', 'bloqueada]', 'hecha]', 'pendiente]']) assert.ok(!html.includes(old), old);
    assert.ok(html.includes('in_progress') && html.includes("blocked: 'bloqueada'") && html.includes('HECHO CUANDO: ') && html.includes('0/0 hechas'));
  }));
