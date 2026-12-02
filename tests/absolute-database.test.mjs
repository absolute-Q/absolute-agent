import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleRequest } from '../mcp/absolute-database.mjs';
import { openStore } from '../lib/absolute-store.mjs';
import { addTask, updateTask } from '../lib/absolute-tasks.mjs';

const SERVER = fileURLToPath(new URL('../mcp/absolute-database.mjs', import.meta.url));
const NAMES = ['memory_save', 'memory_search', 'memory_recent', 'memory_sessions', 'reminder_add', 'reminder_list', 'task_add', 'task_update', 'task_list'];

// Runs fn with ABSOLUTE_HOME and CLAUDE_PROJECT_DIR pointing at fresh temp dirs, then restores them.
async function withEnv(fn) {
  const saved = { home: process.env.ABSOLUTE_HOME, proj: process.env.CLAUDE_PROJECT_DIR };
  process.env.ABSOLUTE_HOME = await mkdtemp(join(tmpdir(), 'abs-mcp-'));
  process.env.CLAUDE_PROJECT_DIR = await mkdtemp(join(tmpdir(), 'abs-proj-'));
  try {
    await fn();
  } finally {
    for (const [k, v] of [['ABSOLUTE_HOME', saved.home], ['CLAUDE_PROJECT_DIR', saved.proj]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

let nextId = 1;
const call = (name, args) => handleRequest({ jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } });
const text = (res) => res.result.content[0].text;

test('initialize echoes the client protocol version, defaults otherwise; initialized sends nothing', async () => {
  const a = await handleRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
  assert.equal(a.result.protocolVersion, '2024-11-05');
  assert.deepEqual(a.result.capabilities, { tools: {} });
  assert.deepEqual(a.result.serverInfo, { name: 'absolute-database', version: '0.1.0' });
  assert.equal((await handleRequest({ jsonrpc: '2.0', id: 2, method: 'initialize' })).result.protocolVersion, '2025-06-18');
  assert.equal(await handleRequest({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.deepEqual((await handleRequest({ jsonrpc: '2.0', id: 3, method: 'ping' })).result, {});
});

test('tools/list exposes exactly the 9 tools with input schemas', async () => {
  const { tools } = (await handleRequest({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result;
  assert.deepEqual(tools.map((t) => t.name), NAMES);
  for (const t of tools) {
    assert.equal(t.inputSchema.type, 'object');
    assert.ok(t.description);
  }
});

test('save, search and recent round-trip; reads before any write say "no memory"', () =>
  withEnv(async () => {
    assert.equal(text(await call('memory_recent', {})), 'no memory');
    assert.equal(text(await call('memory_sessions', {})), 'no memory');
    assert.match(text(await call('memory_save', { content: 'decisión: usar SQLite cifrado' })), /^saved message in mcp-/);
    await call('memory_save', { content: 'resumen del día', kind: 'summary' });
    assert.match(text(await call('memory_search', { query: 'SQLITE' })), / message assistant: decisión: usar SQLite cifrado$/);
    assert.equal(text(await call('memory_search', { query: 'inexistente' })), 'no memory');
    const recent = text(await call('memory_recent', { limit: 5 })).split('\n');
    assert.equal(recent.length, 2);
    assert.match(recent[1], /summary assistant: resumen del día$/);
    assert.equal(text(await call('memory_recent', { kind: 'summary' })).split('\n').length, 1);
    assert.match(text(await call('memory_sessions', {})), /mcp-.* 2 rows$/);
  }));

test('reminder_add then reminder_list; reminders stay out of kind=message reads', () =>
  withEnv(async () => {
    await call('reminder_add', { content: 'revisar el PR' });
    assert.match(text(await call('reminder_list', {})), / reminder assistant: revisar el PR$/);
    assert.equal(text(await call('memory_recent', { kind: 'message' })), 'no memory');
  }));

test('long content is truncated to 500 characters in results', () =>
  withEnv(async () => {
    await call('memory_save', { content: 'x'.repeat(2000) });
    const out = text(await call('memory_recent', {}));
    assert.equal(out.split(': ')[1].length, 500);
  }));

test('unknown method with id gives -32601; without id gives nothing', async () => {
  const res = await handleRequest({ jsonrpc: '2.0', id: 9, method: 'nope/nope' });
  assert.equal(res.error.code, -32601);
  assert.equal(res.id, 9);
  assert.equal(await handleRequest({ jsonrpc: '2.0', method: 'nope/nope' }), null);
});

test('bad arguments and unknown tools give isError true, never throw', () =>
  withEnv(async () => {
    for (const [name, args] of [
      ['memory_save', {}],
      ['memory_save', { content: 5 }],
      ['memory_save', { content: 'x', kind: 'reminder' }],
      ['memory_search', { query: '' }],
      ['memory_recent', { limit: 0 }],
      ['memory_recent', { kind: 'otro' }],
      ['reminder_add', { content: '   ' }],
      ['no_existe', {}],
    ]) {
      const res = await call(name, args);
      assert.equal(res.result.isError, true, `${name} ${JSON.stringify(args)}`);
      assert.match(text(res), /^error: /);
    }
  }));

test('task_add, task_update and task_list round-trip with one line per task', () =>
  withEnv(async () => {
    assert.equal(text(await call('task_list', {})), 'no memory');
    assert.equal(text(await call('task_add', { title: 'Diseñar plan', flow: 'plan' })), 'T1 [pending] [plan] [-] Diseñar plan | depends: - | -');
    assert.equal(
      text(await call('task_add', { title: 'Implementar', agent: 'absolute-fullstack', depends: ['T1'] })),
      'T2 [pending] [feat] [absolute-fullstack] Implementar | depends: T1 | -',
    );
    assert.equal(text(await call('task_update', { id: 'T1', status: 'in_progress', note: 'x'.repeat(300) })), `T1 [in_progress] [plan] [-] Diseñar plan | depends: - | ${'x'.repeat(200)}`);
    assert.equal(text(await call('task_list', {})).split('\n').length, 2);
    assert.match(text(await call('task_list', { status: 'in_progress' })), /^T1 \[in_progress\]/);
    assert.equal(text(await call('task_list', { status: 'done' })), 'no memory');
    assert.equal(text(await call('task_list', { limit: 1 })).split('\n').length, 1);
  }));

test('task tools report lib errors as isError results', () =>
  withEnv(async () => {
    for (const [name, args] of [
      ['task_add', {}],
      ['task_add', { title: 'a', flow: 'zzz' }],
      ['task_add', { title: 'a', depends: ['T9'] }],
      ['task_update', { id: 'T9', status: 'done' }],
      ['task_update', { status: 'done' }],
      ['task_list', { status: 'otro' }],
    ]) {
      const res = await call(name, args);
      assert.equal(res.result.isError, true, `${name} ${JSON.stringify(args)}`);
      assert.match(text(res), /^error: /);
    }
    await call('task_add', { title: 'a' });
    assert.equal((await call('task_update', { id: 'T1', status: 'otro' })).result.isError, true);
  }));

test('tools/call only runs own handlers: inherited names are an unknown-tool error', async () => {
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    const res = await call(name, {});
    assert.equal(res.result.isError, true, name);
    assert.equal(typeof res.result.content[0].text, 'string');
    assert.match(text(res), /unknown tool/);
  }
});

test('text fields are capped (20000 with a marker; task fields lower)', () =>
  withEnv(async () => {
    await call('memory_save', { content: 'a'.repeat(30_000) });
    await call('reminder_add', { content: 'b'.repeat(30_000) });
    await call('task_add', { title: 'c'.repeat(30_000), done_when: 'd'.repeat(30_000) });
    const store = await openStore(process.env.ABSOLUTE_HOME, { create: false });
    try {
      const sid = store.latestSession(process.env.CLAUDE_PROJECT_DIR);
      const rows = store.list(sid);
      assert.equal(rows.length, 3);
      for (const r of rows.slice(0, 2)) {
        assert.equal(r.content.length, 20_000);
        assert.match(r.content, /\[…truncated\]$/);
      }
      const t = JSON.parse(rows[2].content);
      assert.equal(t.title.length, 500); // task fields have their own, lower caps (lib/absolute-tasks.mjs)
      assert.equal(t.doneWhen.length, 1000);
    } finally {
      store.close();
    }
  }));

test('initialize tolerates null or missing params', async () => {
  for (const params of [null, undefined, 'x', 5]) {
    const res = await handleRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params });
    assert.equal(res.result.protocolVersion, '2025-06-18');
  }
  const res = await handleRequest({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: null });
  assert.equal(res.result.isError, true);
});

test('over stdio an oversized line gets -32700 and is discarded; the server keeps running', async () => {
  const home = await mkdtemp(join(tmpdir(), 'abs-mcp-big-'));
  const child = spawn(process.execPath, [SERVER], { env: { ...process.env, ABSOLUTE_HOME: home, CLAUDE_PROJECT_DIR: home }, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stdin.write(`${'x'.repeat(1_500_000)}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'ping' })}\n`);
  child.stdin.end();
  const code = await new Promise((resolve) => child.on('close', resolve));
  assert.equal(code, 0);
  const replies = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(replies.length, 2, out.slice(0, 500));
  assert.equal(replies[0].error.code, -32700);
  assert.deepEqual(replies[1], { jsonrpc: '2.0', id: 7, result: {} });
});

test('end to end over real stdio: initialize, tools/list, tools/call, parse error', async () => {
  const home = await mkdtemp(join(tmpdir(), 'abs-mcp-e2e-'));
  const proj = await mkdtemp(join(tmpdir(), 'abs-proj-e2e-'));
  const child = spawn(process.execPath, [SERVER], { env: { ...process.env, ABSOLUTE_HOME: home, CLAUDE_PROJECT_DIR: proj }, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  const send = (o) => child.stdin.write(`${typeof o === 'string' ? o : JSON.stringify(o)}\n`);
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'memory_save', arguments: { content: 'hola e2e' } } });
  send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'memory_search', arguments: { query: 'e2e' } } });
  send('{no json');
  child.stdin.end();
  const code = await new Promise((resolve) => child.on('close', resolve));
  assert.equal(code, 0);
  const replies = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(replies.length, 5, out);
  assert.equal(replies[0].result.serverInfo.name, 'absolute-database');
  assert.deepEqual(replies[1].result.tools.map((t) => t.name), NAMES);
  assert.match(replies[2].result.content[0].text, /^saved message in /);
  assert.match(replies[3].result.content[0].text, /message assistant: hola e2e$/);
  assert.deepEqual(replies[4], { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'invalid JSON' } });
});

test('task_list default shows every open task plus the 10 newest done tasks; limit caps the total', () =>
  withEnv(async () => {
    const store = await openStore(process.env.ABSOLUTE_HOME);
    const P = { cwd: process.env.CLAUDE_PROJECT_DIR, sessionId: 's1' };
    for (let i = 1; i <= 120; i++) addTask(store, { ...P, title: `t${i}` });
    for (let i = 1; i <= 100; i++) updateTask(store, { ...P, id: `T${i}`, status: 'done' });
    updateTask(store, { ...P, id: 'T110', status: 'in_progress' });
    updateTask(store, { ...P, id: 'T111', status: 'blocked' });
    store.close();
    const ids = (res) => text(res).split('\n').map((l) => l.split(' ')[0]);
    const all = ids(await call('task_list', {}));
    assert.equal(all.length, 20 + 10);
    assert.deepEqual(all.slice(0, 20), Array.from({ length: 20 }, (_, i) => `T${101 + i}`));
    assert.deepEqual(all.slice(20), Array.from({ length: 10 }, (_, i) => `T${91 + i}`));
    assert.deepEqual(ids(await call('task_list', { limit: 5 })), ['T101', 'T102', 'T103', 'T104', 'T105']);
    assert.equal(ids(await call('task_list', { limit: 200 })).length, 30);
    assert.equal((await call('task_list', { limit: 201 })).result.isError, true);
    // with a status filter: the newest `limit` matching tasks, by id (default 100, so T1..T100 fit)
    assert.deepEqual(ids(await call('task_list', { status: 'done', limit: 3 })), ['T98', 'T99', 'T100']);
    assert.equal(ids(await call('task_list', { status: 'done' })).length, 100);
    assert.deepEqual(ids(await call('task_list', { status: 'pending', limit: 2 })), ['T119', 'T120']);
  }));

test('a missing key with an existing database is an error for reads and writes, never "no memory" or a new key', () =>
  withEnv(async () => {
    await call('memory_save', { content: 'x' });
    const { rm, access } = await import('node:fs/promises');
    await rm(join(process.env.ABSOLUTE_HOME, 'key'));
    for (const [name, args] of [['memory_recent', {}], ['task_list', {}], ['memory_save', { content: 'y' }], ['task_add', { title: 't' }]]) {
      const res = await call(name, args);
      assert.equal(res.result.isError, true, name);
      assert.match(text(res), /key/);
    }
    await assert.rejects(access(join(process.env.ABSOLUTE_HOME, 'key')));
  }));

test('task_update enum is English; descriptions are English', async () => {
  const list = await handleRequest({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const upd = list.result.tools.find((t) => t.name === 'task_update');
  assert.deepEqual(upd.inputSchema.properties.status.enum, ['pending', 'in_progress', 'done', 'blocked']);
  for (const t of list.result.tools) assert.doesNotMatch(t.description, /[áéíóúñ]| de | la /, t.name);
});

test('legacy Spanish rows list as English through task_list; legacy status input is accepted by task_update and task_list', () =>
  withEnv(async () => {
    const store = await openStore(process.env.ABSOLUTE_HOME);
    for (const [id, status] of [['T1', 'hecha'], ['T2', 'en_curso'], ['T3', 'pendiente'], ['T4', 'bloqueada']]) {
      store.add('old', { kind: 'task', role: 'assistant', cwd: process.env.CLAUDE_PROJECT_DIR, content: JSON.stringify({ id, title: `vieja ${id}`, flow: 'feat', agent: '', depends: [], doneWhen: '', status, note: 'nota' }) });
    }
    store.close();
    assert.equal(text(await call('task_list', {})), 'T2 [in_progress] [feat] [-] vieja T2 | depends: - | nota\nT3 [pending] [feat] [-] vieja T3 | depends: - | nota\nT4 [blocked] [feat] [-] vieja T4 | depends: - | nota\nT1 [done] [feat] [-] vieja T1 | depends: - | nota');
    assert.match(text(await call('task_list', { status: 'hecha' })), /^T1 \[done\]/);
    assert.match(text(await call('task_update', { id: 'T3', status: 'en_curso' })), /^T3 \[in_progress\]/);
    const bad = await call('task_update', { id: 'T3', status: 'listo' });
    assert.equal(bad.result.isError, true);
    assert.match(text(bad), /invalid status: listo \(pending, in_progress, done, blocked\)/);
  }));
