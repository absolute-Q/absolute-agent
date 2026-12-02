import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFile, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../hooks/absolute-capture.mjs';
import { openStore } from '../lib/absolute-store.mjs';

const script = fileURLToPath(new URL('../hooks/absolute-capture.mjs', import.meta.url));
const tmp = () => mkdtemp(join(tmpdir(), 'abs-capture-'));
const rows = async (dir, sid = 's1') => {
  const store = await openStore(dir);
  const r = store.list(sid, { kind: 'message' });
  store.close();
  return r.map(({ role, content }) => ({ role, content }));
};

// Synthetic transcript lines in the shape of Claude Code: one content block per line.
const line = (type, content, extra = {}) => JSON.stringify({ type, isSidechain: false, message: { role: type, content }, ...extra }) + '\n';
const text = (t) => line('assistant', [{ type: 'text', text: t }]);
const thinking = line('assistant', [{ type: 'thinking', thinking: 'PENSANDO', signature: 'x' }]);
const toolUse = line('assistant', [{ type: 'tool_use', id: 't', name: 'Bash', input: { command: 'ls' } }]);
const toolResult = line('user', [{ type: 'tool_result', tool_use_id: 't', content: 'SALIDA' }]);
const stop = (dir, extra) => handle({ hook_event_name: 'Stop', session_id: 's1', cwd: '/p', ...extra }, dir);

test('UserPromptSubmit stores the prompt as a user message', async () => {
  const dir = await tmp();
  assert.equal(await handle({ hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: '/p', prompt: 'hola' }, dir), '');
  assert.deepEqual(await rows(dir), [{ role: 'user', content: 'hola' }]);
});

test('UserPromptSubmit without a prompt stores nothing and creates nothing', async () => {
  const dir = await tmp();
  await handle({ hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: '/p' }, dir);
  assert.deepEqual(await readdirSafe(dir), []);
});
const readdirSafe = (d) => import('node:fs/promises').then((m) => m.readdir(d));

test('Stop stores only assistant text: no thinking, tool_use, tool_result or sidechain', async () => {
  const dir = await tmp();
  const tp = join(dir, 't.jsonl');
  await writeFile(tp, text('uno') + thinking + toolUse + toolResult + line('assistant', [{ type: 'text', text: 'SUB' }], { isSidechain: true }) + text('dos'));
  await stop(dir, { transcript_path: tp });
  assert.deepEqual(await rows(dir), [{ role: 'assistant', content: 'uno' }, { role: 'assistant', content: 'dos' }]);
});

test('Stop advances the cursor: no duplicates, partial last line waits', async () => {
  const dir = await tmp();
  const tp = join(dir, 't.jsonl');
  await writeFile(tp, text('uno'));
  await stop(dir, { transcript_path: tp });
  await stop(dir, { transcript_path: tp });
  assert.equal((await rows(dir)).length, 1);
  const partial = text('tres');
  await appendFile(tp, text('dos') + partial.slice(0, 20));
  await stop(dir, { transcript_path: tp });
  assert.deepEqual((await rows(dir)).map((r) => r.content), ['uno', 'dos']);
  await appendFile(tp, partial.slice(20));
  await stop(dir, { transcript_path: tp });
  assert.deepEqual((await rows(dir)).map((r) => r.content), ['uno', 'dos', 'tres']);
});

test('Stop falls back to last_assistant_message once when the transcript has nothing new', async () => {
  const dir = await tmp();
  const tp = join(dir, 't.jsonl');
  await writeFile(tp, toolResult);
  await stop(dir, { transcript_path: tp, last_assistant_message: 'respuesta' });
  await stop(dir, { transcript_path: tp, last_assistant_message: 'respuesta' });
  assert.deepEqual(await rows(dir), [{ role: 'assistant', content: 'respuesta' }]);
});

test('identical real transcript replies in two Stops are both stored', async () => {
  const dir = await tmp();
  const tp = join(dir, 't.jsonl');
  await writeFile(tp, text('Listo.'));
  await stop(dir, { transcript_path: tp, last_assistant_message: 'Listo.' });
  await appendFile(tp, text('Listo.'));
  await stop(dir, { transcript_path: tp, last_assistant_message: 'Listo.' });
  assert.deepEqual((await rows(dir)).map((r) => r.content), ['Listo.', 'Listo.']);
});

test('the fallback alone stores an identical message once, without a transcript', async () => {
  const dir = await tmp();
  await stop(dir, { last_assistant_message: 'Listo.' });
  await stop(dir, { last_assistant_message: 'Listo.' });
  assert.deepEqual((await rows(dir)).map((r) => r.content), ['Listo.']);
});

test('a session first created by Stop gets the cwd of the hook input', async () => {
  const dir = await tmp();
  const tp = join(dir, 't.jsonl');
  await writeFile(tp, text('uno'));
  await stop(dir, { transcript_path: tp, cwd: '/proyecto-y' });
  const store = await openStore(dir);
  assert.equal(store.latestSession('/proyecto-y'), 's1');
  assert.equal(store.latestSession(process.cwd()), null);
  store.close();
});

test('Stop with a missing transcript does not throw and uses the fallback', async () => {
  const dir = await tmp();
  await stop(dir, { transcript_path: join(dir, 'nope.jsonl'), last_assistant_message: 'ok' });
  assert.deepEqual(await rows(dir), [{ role: 'assistant', content: 'ok' }]);
  await stop(dir, { session_id: 's2' });
  assert.deepEqual(await rows(dir, 's2'), []);
});

test('long messages are truncated to 20000 characters plus a marker', async () => {
  const dir = await tmp();
  await stop(dir, { last_assistant_message: 'a'.repeat(30_000) });
  const [r] = await rows(dir);
  assert.ok(r.content.length < 20_050 && r.content.startsWith('a'.repeat(20_000)) && r.content.endsWith('[truncated]'));
});

test('content is encrypted at rest', async () => {
  const dir = await tmp();
  await handle({ hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: '/p', prompt: 'SECRETO-visible' }, dir);
  const { readFile } = await import('node:fs/promises');
  assert.equal((await readFile(join(dir, 'db.sqlite'))).includes('SECRETO-visible'), false);
});

test('end to end through stdin: stdout stays empty and the row is stored', async () => {
  const dir = await tmp();
  const run = (input) =>
    new Promise((resolve) => {
      const p = spawn(process.execPath, [script], { env: { ...process.env, ABSOLUTE_HOME: dir } });
      let out = '', err = '';
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => (err += d));
      p.on('close', (code) => resolve({ code, out, err }));
      p.stdin.end(JSON.stringify(input));
    });
  const a = await run({ hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: '/p', prompt: 'hola' });
  const b = await run({ hook_event_name: 'Stop', session_id: 's1', cwd: '/p', transcript_path: '/no/existe.jsonl', last_assistant_message: 'listo' });
  for (const r of [a, b]) assert.deepEqual([r.code, r.out], [0, '']);
  assert.match(b.err, /unreadable transcript/);
  assert.deepEqual(await rows(dir), [{ role: 'user', content: 'hola' }, { role: 'assistant', content: 'listo' }]);
});

test('invalid stdin exits 1 with a stderr message', async () => {
  const code = await new Promise((resolve) => {
    const p = spawn(process.execPath, [script], { env: { ...process.env, ABSOLUTE_HOME: '/nonexistent-ignored' } });
    p.on('close', resolve);
    p.stdin.end('no json');
  });
  assert.equal(code, 1);
});

test('a failing add leaves the cursor unchanged and loses nothing: the next run stores every message once', async () => {
  const dir = await tmp();
  const tp = join(dir, 't.jsonl');
  await handle({ hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: '/p', prompt: 'hola' }, dir);
  await writeFile(tp, text('uno') + text('dos'));
  const { DatabaseSync } = await import('node:sqlite');
  const raw = new DatabaseSync(join(dir, 'db.sqlite'));
  const { table_name } = raw.prepare('SELECT table_name FROM sessions').get();
  raw.exec(`CREATE TRIGGER boom AFTER INSERT ON ${table_name} WHEN NEW.id = 3 BEGIN SELECT RAISE(ABORT, 'boom'); END`);
  await assert.rejects(stop(dir, { transcript_path: tp }), /boom/);
  const s = await openStore(dir);
  assert.equal(s.cursor('s1'), 0);
  s.close();
  assert.deepEqual((await rows(dir)).map((r) => r.content), ['hola']);
  raw.exec('DROP TRIGGER boom');
  raw.close();
  await stop(dir, { transcript_path: tp });
  assert.deepEqual((await rows(dir)).map((r) => r.content), ['hola', 'uno', 'dos']);
});

test('a reply stored as fallback is not stored again when the transcript catches up', async () => {
  const dir = await tmp();
  const tp = join(dir, 't.jsonl');
  await writeFile(tp, toolResult);
  await stop(dir, { transcript_path: tp, last_assistant_message: 'respuesta' });
  await appendFile(tp, text('respuesta') + text('siguiente'));
  await stop(dir, { transcript_path: tp, last_assistant_message: 'siguiente' });
  assert.deepEqual((await rows(dir)).map((r) => r.content), ['respuesta', 'siguiente']);
});

test('the fallback marker drops only one matching transcript text; identical real replies are both kept', async () => {
  const dir = await tmp();
  const tp = join(dir, 't.jsonl');
  await writeFile(tp, toolResult);
  await stop(dir, { transcript_path: tp, last_assistant_message: 'Listo.' });
  await appendFile(tp, text('Listo.') + text('Listo.'));
  await stop(dir, { transcript_path: tp });
  assert.deepEqual((await rows(dir)).map((r) => r.content), ['Listo.', 'Listo.']);
  await appendFile(tp, text('Listo.'));
  await stop(dir, { transcript_path: tp });
  assert.deepEqual((await rows(dir)).map((r) => r.content), ['Listo.', 'Listo.', 'Listo.']);
});

test('two identical replies in one transcript without any fallback are both stored', async () => {
  const dir = await tmp();
  const tp = join(dir, 't.jsonl');
  await writeFile(tp, text('Listo.') + text('Listo.'));
  await stop(dir, { transcript_path: tp, last_assistant_message: 'Listo.' });
  assert.deepEqual((await rows(dir)).map((r) => r.content), ['Listo.', 'Listo.']);
});

test('16 parallel Stop hooks over one 300-line transcript store every message exactly once', async () => {
  const dir = await tmp();
  (await openStore(dir)).close();
  const tp = join(dir, 't.jsonl');
  const n = 300;
  await writeFile(tp, Array.from({ length: n }, (_, i) => text(`msg-${i}`)).join(''));
  const input = JSON.stringify({ hook_event_name: 'Stop', session_id: 's1', cwd: '/p', transcript_path: tp });
  const run = () => new Promise((resolve) => {
    const p = spawn(process.execPath, [script], { env: { ...process.env, ABSOLUTE_HOME: dir } });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (c) => resolve({ c, err }));
    p.stdin.end(input);
  });
  const res = await Promise.all(Array.from({ length: 16 }, run));
  assert.deepEqual(res.filter((r) => r.c !== 0).map((r) => r.err.split('\n')[0]), []);
  const store = await openStore(dir);
  const got = store.list('s1', { kind: 'message', limit: 10_000 }).map((r) => r.content);
  store.close();
  assert.equal(got.length, n);
  assert.equal(new Set(got).size, n);
});
