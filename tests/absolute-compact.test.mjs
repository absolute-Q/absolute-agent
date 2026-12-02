import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handle } from '../hooks/absolute-compact.mjs';
import { openStore } from '../lib/absolute-store.mjs';

const tmp = () => mkdtemp(join(tmpdir(), 'abs-compact-'));

test('PreCompact prints the ABSOLUTE/1 format', async () => {
  const out = await handle({ hook_event_name: 'PreCompact' }, await tmp());
  assert.match(out, /^Summarize the conversation in ABSOLUTE\/1 format/);
  for (const sec of ['STATUS:', 'DONE:', 'PENDING:', 'RISK:']) assert.ok(out.includes(sec), sec);
  for (const old of ['EST:', 'HECHO:', 'PEND:', 'RIESGO:']) assert.ok(!out.includes(old), old);
  assert.match(out, /reply to the user in the user's language/i);
  assert.ok(out.length < 10_000);
});

test('PostCompact stores the summary as an encrypted row, never in plain text', async () => {
  const dir = await tmp();
  const input = { hook_event_name: 'PostCompact', cwd: '/p', session_id: 's1', trigger: 'auto', compact_summary: 'SECRETO-visible' };
  assert.equal(await handle(input, dir), '');
  assert.equal((await readFile(join(dir, 'db.sqlite'))).includes('SECRETO-visible'), false);
  const store = await openStore(dir, { create: false });
  const [row] = store.latest('/p', { kind: 'summary' });
  store.close();
  assert.equal(row.content, 'SECRETO-visible');
  assert.equal(row.role, 'assistant');
});

test('PostCompact leaves no loose .enc snapshot files', async () => {
  const dir = await tmp();
  await handle({ hook_event_name: 'PostCompact', cwd: '/p', session_id: 's1', compact_summary: 'x' }, dir);
  const files = await readdir(dir, { recursive: true });
  assert.equal(files.some((f) => f.endsWith('.enc')), false);
  assert.ok(files.includes('db.sqlite'));
});

test('PostCompact without compact_summary fails instead of saving nothing silently', async () => {
  await assert.rejects(handle({ hook_event_name: 'PostCompact' }, await tmp()), /nothing was saved/);
});

test('other events print nothing', async () => {
  assert.equal(await handle({ hook_event_name: 'Stop' }, await tmp()), '');
});
