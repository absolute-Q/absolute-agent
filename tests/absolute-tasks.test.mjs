import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STATUSES, addTask, listTasks, normalizeStatus, summary, updateTask } from '../lib/absolute-tasks.mjs';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../lib/absolute-store.mjs';

const fresh = async () => openStore(await mkdtemp(join(tmpdir(), 'abs-tasks-')));
const P = { cwd: '/p', sessionId: 's1' };

test('add assigns sequential ids and starts pending', async () => {
  const s = await fresh();
  assert.equal(addTask(s, { ...P, title: 'uno' }).id, 'T1');
  const t2 = addTask(s, { ...P, title: 'dos', flow: 'fix', agent: 'absolute-fullstack', depends: ['T1'], doneWhen: 'test verde' });
  assert.deepEqual([t2.id, t2.status, t2.flow, t2.depends, t2.doneWhen], ['T2', 'pending', 'fix', ['T1'], 'test verde']);
  assert.deepEqual(listTasks(s, { cwd: '/p' }).map((t) => t.id), ['T1', 'T2']);
});

test('update appends a row and the newest state wins, keeping the other fields', async () => {
  const s = await fresh();
  addTask(s, { ...P, title: 'uno', agent: 'a' });
  updateTask(s, { ...P, id: 'T1', status: 'in_progress' });
  const done = updateTask(s, { ...P, id: 'T1', status: 'done', note: 'node --test: 12/12' });
  assert.deepEqual([done.status, done.note, done.agent, done.title], ['done', 'node --test: 12/12', 'a', 'uno']);
  const [t] = listTasks(s, { cwd: '/p' });
  assert.deepEqual([t.status, t.note], ['done', 'node --test: 12/12']);
  assert.equal(s.list('s1', { kind: 'task' }).length, 3);
});

test('a task added in one session can be updated from another', async () => {
  const s = await fresh();
  addTask(s, { cwd: '/p', sessionId: 's1', title: 'uno' });
  updateTask(s, { cwd: '/p', sessionId: 's2', id: 'T1', status: 'done' });
  assert.equal(listTasks(s, { cwd: '/p' })[0].status, 'done');
});

test('rejects bad input without writing anything', async () => {
  const s = await fresh();
  addTask(s, { ...P, title: 'uno' });
  assert.throws(() => addTask(s, { ...P, title: '  ' }), /title/);
  assert.throws(() => addTask(s, { ...P, title: 'x', flow: 'nope' }), /flow/);
  assert.throws(() => addTask(s, { ...P, title: 'x', depends: ['T9'] }), /missing tasks/);
  assert.throws(() => updateTask(s, { ...P, id: 'T9', status: 'done' }), /task not found/);
  assert.throws(() => updateTask(s, { ...P, id: 'T1', status: 'listo' }), /status/);
  assert.equal(s.list('s1', { kind: 'task' }).length, 1);
});

test('tasks are per project and filterable by status', async () => {
  const s = await fresh();
  addTask(s, { cwd: '/a', sessionId: 'sa', title: 'a1' });
  addTask(s, { cwd: '/a', sessionId: 'sa', title: 'a2' });
  addTask(s, { cwd: '/b', sessionId: 'sb', title: 'b1' });
  updateTask(s, { cwd: '/a', sessionId: 'sa', id: 'T2', status: 'done' });
  assert.equal(listTasks(s, { cwd: '/b' }).length, 1);
  assert.equal(listTasks(s, { cwd: '/b' })[0].id, 'T1');
  assert.deepEqual(listTasks(s, { cwd: '/a', status: 'done' }).map((t) => t.id), ['T2']);
  assert.deepEqual(summary(listTasks(s, { cwd: '/a' })), { total: 2, pending: 1, in_progress: 0, done: 1, blocked: 0 });
});

test('without a session id it reuses the latest session of the project, or creates one', async () => {
  const s = await fresh();
  addTask(s, { cwd: '/p', title: 'nueva' });
  assert.match(s.latestSession('/p'), /^tasks-\d{4}-\d{2}-\d{2}$/);
  s.add('real', { content: 'x', cwd: '/p' });
  addTask(s, { cwd: '/p', title: 'otra' });
  assert.equal(s.list('real', { kind: 'task' }).length, 1);
});

test('task text never reaches the database file in plain text', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-tasks-'));
  const s = await openStore(dir);
  addTask(s, { ...P, title: 'TITULO-SECRETO-visible' });
  s.close();
  assert.equal((await readFile(join(dir, 'db.sqlite'))).includes('TITULO-SECRETO-visible'), false);
});

const children = (n, code, dir) =>
  Promise.all(
    Array.from({ length: n }, (_, i) => new Promise((resolve) => {
      const p = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, ABSOLUTE_HOME: dir, CHILD: String(i) } });
      let err = '';
      p.stderr.on('data', (d) => (err += d));
      p.on('close', (c) => resolve({ c, err }));
    })),
  );
const lib = (f) => JSON.stringify(new URL(`../lib/${f}`, import.meta.url).href);

test('parallel task_add from 12 processes gives unique, contiguous ids', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-tasks-'));
  (await openStore(dir)).close();
  const code = `import { openStore } from ${lib('absolute-store.mjs')}; import { addTask } from ${lib('absolute-tasks.mjs')};
    const s = await openStore(process.env.ABSOLUTE_HOME);
    addTask(s, { cwd: '/p', sessionId: 's1', title: 't' + process.env.CHILD }); s.close();`;
  const res = await children(12, code, dir);
  assert.deepEqual(res.filter((r) => r.c !== 0).map((r) => r.err.split('\n')[0]), []);
  const s = await openStore(dir);
  assert.deepEqual(listTasks(s, { cwd: '/p' }).map((t) => t.id), Array.from({ length: 12 }, (_, i) => `T${i + 1}`));
  assert.equal(s.list('s1', { kind: 'task', limit: 100 }).length, 12);
  s.close();
});

test('concurrent updates of one task keep a coherent final state (the note is never lost)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-tasks-'));
  const s0 = await openStore(dir);
  addTask(s0, { ...P, title: 'uno' });
  s0.close();
  const code = `import { openStore } from ${lib('absolute-store.mjs')}; import { updateTask } from ${lib('absolute-tasks.mjs')};
    const s = await openStore(process.env.ABSOLUTE_HOME);
    const noted = process.env.CHILD === '0';
    updateTask(s, { cwd: '/p', sessionId: 's1', id: 'T1', status: noted ? 'in_progress' : 'blocked', ...(noted ? { note: 'NOTA' } : {}) }); s.close();`;
  const res = await children(12, code, dir);
  assert.deepEqual(res.filter((r) => r.c !== 0).map((r) => r.err.split('\n')[0]), []);
  const s = await openStore(dir);
  const [t] = listTasks(s, { cwd: '/p' });
  assert.equal(t.note, 'NOTA');
  assert.equal(s.list('s1', { kind: 'task', limit: 100 }).length, 13);
  s.close();
});

test('depends is de-duplicated and limited to 50 entries', async () => {
  const s = await fresh();
  for (let i = 0; i < 51; i++) addTask(s, { ...P, title: `t${i}` });
  assert.deepEqual(addTask(s, { ...P, title: 'x', depends: ['T1', 'T2', 'T1', 'T2'] }).depends, ['T1', 'T2']);
  const ids = Array.from({ length: 51 }, (_, i) => `T${i + 1}`);
  assert.equal(addTask(s, { ...P, title: 'y', depends: ids.slice(0, 50) }).depends.length, 50);
  assert.throws(() => addTask(s, { ...P, title: 'z', depends: ids }), /50/);
  assert.equal(addTask(s, { ...P, title: 'w', depends: [...ids.slice(0, 50), ...ids.slice(0, 50)] }).depends.length, 50);
});

test('note: string only, null/undefined keeps the current one, capped at 2000', async () => {
  const s = await fresh();
  addTask(s, { ...P, title: 'uno' });
  updateTask(s, { ...P, id: 'T1', status: 'in_progress', note: 'primera' });
  assert.equal(updateTask(s, { ...P, id: 'T1', status: 'in_progress', note: null }).note, 'primera');
  assert.equal(updateTask(s, { ...P, id: 'T1', status: 'in_progress' }).note, 'primera');
  for (const bad of [5, {}, ['x'], true]) assert.throws(() => updateTask(s, { ...P, id: 'T1', status: 'done', note: bad }), /note/);
  assert.equal(updateTask(s, { ...P, id: 'T1', status: 'done', note: 'n'.repeat(3000) }).note.length, 2000);
  assert.equal(listTasks(s, { cwd: '/p' })[0].status, 'done');
});

test('title, doneWhen and agent are capped at 500, 1000 and 100 characters', async () => {
  const s = await fresh();
  const t = addTask(s, { ...P, title: 'a'.repeat(900), doneWhen: 'b'.repeat(2000), agent: 'c'.repeat(300) });
  assert.deepEqual([t.title.length, t.doneWhen.length, t.agent.length], [500, 1000, 100]);
});

test('addTask refuses to run over unreadable task rows instead of reusing an id, and writes nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-tasks-'));
  const s = await openStore(dir);
  addTask(s, { ...P, title: 'uno' });
  addTask(s, { ...P, title: 'dos' });
  const raw = new DatabaseSync(join(dir, 'db.sqlite'));
  const { table_name } = raw.prepare('SELECT table_name FROM sessions').get();
  raw.prepare(`UPDATE ${table_name} SET content = zeroblob(64) WHERE id = 2`).run();
  const count = () => raw.prepare(`SELECT COUNT(*) AS n FROM ${table_name}`).get().n;
  assert.throws(() => addTask(s, { ...P, title: 'tres' }), /unreadable rows/);
  assert.equal(count(), 2);
  assert.deepEqual(listTasks(s, { cwd: '/p' }).map((t) => t.id), ['T1']);
  raw.close();
  s.close();
});

// Legacy rows are written exactly as the pre-English code did: JSON task rows with Spanish status strings.
function legacyRow(store, cwd, id, status, title = `legacy ${id}`) {
  store.add('legacy', { kind: 'task', role: 'assistant', cwd, content: JSON.stringify({ id, title, flow: 'feat', agent: '', depends: [], doneWhen: '', status, note: 'nota vieja' }) });
}

test('STATUSES are English and normalizeStatus maps legacy values, leaving everything else unchanged', () => {
  assert.deepEqual(STATUSES, ['pending', 'in_progress', 'done', 'blocked']);
  assert.deepEqual(['pendiente', 'en_curso', 'hecha', 'bloqueada'].map(normalizeStatus), ['pending', 'in_progress', 'done', 'blocked']);
  assert.deepEqual(STATUSES.map(normalizeStatus), STATUSES);
  assert.equal(normalizeStatus('listo'), 'listo');
  assert.equal(normalizeStatus(5), 5);
  assert.equal(normalizeStatus(undefined), undefined);
});

test('legacy rows list as English statuses without being rewritten; status filter and summary use English keys', async () => {
  const s = await fresh();
  legacyRow(s, '/p', 'T1', 'hecha');
  legacyRow(s, '/p', 'T2', 'en_curso');
  legacyRow(s, '/p', 'T3', 'pendiente');
  legacyRow(s, '/p', 'T4', 'bloqueada');
  const all = listTasks(s, { cwd: '/p' });
  assert.deepEqual(all.map((t) => [t.id, t.status, t.title, t.note]), [['T1', 'done', 'legacy T1', 'nota vieja'], ['T2', 'in_progress', 'legacy T2', 'nota vieja'], ['T3', 'pending', 'legacy T3', 'nota vieja'], ['T4', 'blocked', 'legacy T4', 'nota vieja']]);
  assert.deepEqual(listTasks(s, { cwd: '/p', status: 'done' }).map((t) => t.id), ['T1']);
  assert.deepEqual(summary(all), { total: 4, pending: 1, in_progress: 1, done: 1, blocked: 1 });
  assert.equal(s.list('legacy', { kind: 'task' }).length, 4);
  assert.match(s.list('legacy', { kind: 'task' })[0].content, /"status":"hecha"/);
});

test('addTask stores pending; updateTask accepts English or legacy input and stores English', async () => {
  const s = await fresh();
  addTask(s, { ...P, title: 'uno' });
  assert.match(s.list('s1', { kind: 'task' })[0].content, /"status":"pending"/);
  assert.equal(updateTask(s, { ...P, id: 'T1', status: 'en_curso' }).status, 'in_progress');
  assert.equal(updateTask(s, { ...P, id: 'T1', status: 'done' }).status, 'done');
  assert.equal(updateTask(s, { ...P, id: 'T1', status: 'bloqueada' }).status, 'blocked');
  assert.match(s.list('s1', { kind: 'task' }).at(-1).content, /"status":"blocked"/);
  assert.throws(() => updateTask(s, { ...P, id: 'T1', status: 'listo' }), /invalid status: listo \(pending, in_progress, done, blocked\)/);
});
