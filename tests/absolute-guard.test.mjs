import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handle } from '../hooks/absolute-guard.mjs';
import { handle as capture } from '../hooks/absolute-capture.mjs';
import { openStore } from '../lib/absolute-store.mjs';

const ghToken = 'gh' + 'p_' + 'a1B2c3D4'.repeat(5);
const awsKey = 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP';
const tmp = () => mkdtemp(join(tmpdir(), 'abs-guard-'));
const prompt = (dir, p, extra = {}) => handle({ hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: '/p', prompt: p, ...extra }, dir);

test('a clean prompt passes: no output and nothing created', async () => {
  const dir = await tmp();
  assert.equal(await prompt(dir, 'arregla el bug del login'), '');
  assert.deepEqual(await readdir(dir), []);
});

test('other events and missing prompts pass', async () => {
  const dir = await tmp();
  assert.equal(await handle({ hook_event_name: 'Stop', session_id: 's1' }, dir), '');
  assert.equal(await prompt(dir, undefined), '');
});

test('a prompt with a secret is blocked with a warning that never repeats the secret', async () => {
  const dir = await tmp();
  const out = JSON.parse(await prompt(dir, `mi token es ${ghToken} usalo`));
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /github-token/);
  assert.match(out.reason, /cifrad/i);
  assert.ok(!out.reason.includes(ghToken));
  assert.match(out.reason, /mi token es \[REDACTADO\] usalo/); // masked copy so the user can resend
});

test('the secret is sealed in the vault, readable only through the store API', async () => {
  const dir = await tmp();
  await prompt(dir, `uno ${ghToken} dos ${awsKey}`);
  const store = await openStore(dir);
  try {
    const list = store.vaultList();
    assert.deepEqual(list.map((r) => r.type), ['github-token', 'aws-access-key']);
    assert.equal(store.vaultGet(list[0].id).value, ghToken);
    assert.equal(store.vaultGet(list[1].id).value, awsKey);
    assert.ok(list.every((r) => !('value' in r)));
    assert.deepEqual(store.search('p_a1B2'), []); // memory search never reaches the vault
    assert.deepEqual(store.sessions(), []);
  } finally {
    store.close();
  }
});

test('the block works without a session id', async () => {
  const dir = await tmp();
  const out = JSON.parse(await handle({ hook_event_name: 'UserPromptSubmit', prompt: `k ${awsKey}` }, dir));
  assert.equal(out.decision, 'block');
});

test('capture stores the redacted prompt and the redacted reply, never the secret', async () => {
  const dir = await tmp();
  await capture({ hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: '/p', prompt: `usa ${ghToken} ya` }, dir);
  await capture({ hook_event_name: 'Stop', session_id: 's1', cwd: '/p', last_assistant_message: `Tu clave es ${awsKey}.` }, dir);
  const store = await openStore(dir);
  try {
    const rows = store.list('s1', { kind: 'message' }).map((r) => r.content);
    assert.deepEqual(rows, ['usa [REDACTADO] ya', 'Tu clave es [REDACTADO].']);
    assert.deepEqual(store.search(ghToken), []);
  } finally {
    store.close();
  }
});
