import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handle as compact } from '../hooks/absolute-compact.mjs';
import { handle as resume } from '../hooks/absolute-resume.mjs';
import { openStore } from '../lib/absolute-store.mjs';
import { addTask, updateTask } from '../lib/absolute-tasks.mjs';

const tmp = () => mkdtemp(join(tmpdir(), 'abs-resume-'));
const save = (dir, summary, cwd = '/p', session_id = 's') => compact({ hook_event_name: 'PostCompact', cwd, session_id, trigger: 'auto', compact_summary: summary }, dir);
const remind = async (dir, content, cwd = '/p', sid = 's') => {
  const store = await openStore(dir);
  store.add(sid, { kind: 'reminder', content, cwd });
  store.close();
};
const ctx = (out) => JSON.parse(out).hookSpecificOutput;

test('round trip: PostCompact summary comes back as SessionStart additionalContext', async () => {
  const dir = await tmp();
  await save(dir, 'ABSOLUTE/1\nOBJ: demo');
  const out = ctx(await resume({ source: 'startup', cwd: '/p' }, dir));
  assert.equal(out.hookEventName, 'SessionStart');
  assert.match(out.additionalContext, /^ABSOLUTE memory restored \(\d{4}-/);
  assert.match(out.additionalContext, /absolute-database/);
  assert.match(out.additionalContext, /OBJ: demo$/);
});

test('restores on resume and clear too', async () => {
  const dir = await tmp();
  await save(dir, 'x');
  for (const source of ['resume', 'clear']) assert.notEqual(await resume({ source, cwd: '/p' }, dir), '');
});

test('prints nothing for compact, fork and other sources', async () => {
  const dir = await tmp();
  await save(dir, 'x');
  for (const source of ['compact', 'fork', undefined]) assert.equal(await resume({ source, cwd: '/p' }, dir), '');
});

test('appends up to 5 latest reminders under REMINDERS', async () => {
  const dir = await tmp();
  await save(dir, 'ABSOLUTE/1\nOBJ: demo');
  for (let i = 1; i <= 7; i++) await remind(dir, `recordatorio ${i}`);
  const text = ctx(await resume({ source: 'startup', cwd: '/p' }, dir)).additionalContext;
  const [, rem] = text.split('REMINDERS\n');
  assert.equal(rem.split('\n').length, 5);
  assert.match(rem, /- recordatorio 7/);
  assert.doesNotMatch(rem, /recordatorio 2\b/);
});

const addT = async (dir, title, status, cwd = '/p') => {
  const store = await openStore(dir);
  const t = addTask(store, { cwd, title });
  if (status) updateTask(store, { cwd, id: t.id, status });
  store.close();
};

test('appends PENDING TASKS after summary and reminders: only pending/in_progress, max 8 lines', async () => {
  const dir = await tmp();
  await save(dir, 'ABSOLUTE/1\nOBJ: demo');
  await remind(dir, 'recordatorio 1');
  await addT(dir, 'hecha ya', 'done');
  await addT(dir, 'bloqueada ya', 'blocked');
  await addT(dir, 'en curso', 'in_progress');
  for (let i = 0; i < 9; i++) await addT(dir, `pendiente ${i}`);
  const text = ctx(await resume({ source: 'startup', cwd: '/p' }, dir)).additionalContext;
  assert.ok(text.indexOf('\n\nREMINDERS\n') < text.indexOf('\n\nPENDING TASKS\n'));
  const lines = text.split('PENDING TASKS\n')[1].split('\n');
  assert.equal(lines.length, 8);
  assert.equal(lines[0], '- T3 [in_progress] en curso');
  assert.equal(lines[1], '- T4 [pending] pendiente 0');
  assert.doesNotMatch(text, /hecha ya|bloqueada ya/);
  assert.ok(text.length <= 9000);
});

test('tasks alone (no summary, no reminders) still produce context; long titles are cut to 160', async () => {
  const dir = await tmp();
  await addT(dir, 't'.repeat(500));
  const text = ctx(await resume({ source: 'startup', cwd: '/p' }, dir)).additionalContext;
  assert.match(text, /^ABSOLUTE memory restored \(\d{4}-/);
  assert.match(text, new RegExp(`PENDING TASKS\\n- T1 \\[pending\\] t{160}$`));
  assert.equal(await resume({ source: 'startup', cwd: '/b' }, dir), '');
});

test('only finished tasks and nothing else prints nothing; tasks never push the context past 9000', async () => {
  const dir = await tmp();
  await addT(dir, 'listo', 'done');
  assert.equal(await resume({ source: 'startup', cwd: '/p' }, dir), '');
  await save(dir, 'a'.repeat(50_000));
  for (let i = 0; i < 8; i++) await addT(dir, 'x'.repeat(500));
  const text = ctx(await resume({ source: 'startup', cwd: '/p' }, dir)).additionalContext;
  assert.ok(text.length <= 9000);
  assert.equal(text.split('PENDING TASKS\n')[1].split('\n').length, 8);
});

test('the intro does not order continuing: memory is context, PENDING and tasks only if the user chooses to continue', async () => {
  const dir = await tmp();
  await save(dir, 'x');
  const text = ctx(await resume({ source: 'startup', cwd: '/p' }, dir)).additionalContext;
  assert.doesNotMatch(text, /Continue from PENDING/);
  assert.match(text, /if the user chooses to continue/i);
  assert.match(text, /task_\*/);
});

test('prints nothing and creates nothing when there is no memory', async () => {
  const dir = await tmp();
  assert.equal(await resume({ source: 'startup', cwd: '/p' }, dir), '');
  await assert.rejects(access(join(dir, 'key')));
  await assert.rejects(access(join(dir, 'db.sqlite')));
});

test('memory is per project', async () => {
  const dir = await tmp();
  await save(dir, 'x', '/a');
  await remind(dir, 'r', '/a', 'sa');
  assert.equal(await resume({ source: 'startup', cwd: '/b' }, dir), '');
});

test('fails loudly when the key is missing or the data was tampered with', async () => {
  const dir = await tmp();
  await save(dir, 'x');
  const store = await openStore(dir);
  store.close();
  const key = await (await import('node:fs/promises')).readFile(join(dir, 'key'));
  await writeFile(join(dir, 'key'), Buffer.alloc(32, 7));
  await assert.rejects(resume({ source: 'startup', cwd: '/p' }, dir));
  await writeFile(join(dir, 'key'), key);
  await rm(join(dir, 'key'));
  await assert.rejects(resume({ source: 'startup', cwd: '/p' }, dir), /is missing/);
});

test('caps the injected context at 10000 characters (9000 used), truncating the summary first', async () => {
  const dir = await tmp();
  await save(dir, 'a'.repeat(50_000));
  for (let i = 0; i < 5; i++) await remind(dir, 'r'.repeat(1000));
  const text = ctx(await resume({ source: 'startup', cwd: '/p' }, dir)).additionalContext;
  assert.ok(text.length <= 9000);
  assert.equal(text.split('\n- ').length - 1, 5);
});

test('legacy Spanish task rows are listed as English open tasks; the intro tells the agent to reply in the user language', async () => {
  const dir = await tmp();
  const store = await openStore(dir);
  for (const [id, status] of [['T1', 'hecha'], ['T2', 'en_curso'], ['T3', 'pendiente'], ['T4', 'bloqueada']]) {
    store.add('old', { kind: 'task', role: 'assistant', cwd: '/p', content: JSON.stringify({ id, title: `vieja ${id}`, flow: 'feat', agent: '', depends: [], doneWhen: '', status, note: '' }) });
  }
  store.close();
  const text = ctx(await resume({ source: 'startup', cwd: '/p' }, dir)).additionalContext;
  assert.equal(text.split('PENDING TASKS\n')[1], '- T2 [in_progress] vieja T2\n- T3 [pending] vieja T3');
  assert.doesNotMatch(text, /vieja T1|vieja T4|en_curso|pendiente\]/);
  assert.match(text, /Reply to the user in the user's language/);
});
