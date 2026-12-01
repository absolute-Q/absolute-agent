import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readConfig, writeConfig, DEFAULTS } from '../lib/absolute-config.mjs';

const tmp = () => mkdtemp(join(tmpdir(), 'abs-cfg-'));

test('readConfig returns defaults for a missing dir or file', async () => {
  assert.deepEqual(readConfig(join(await tmp(), 'nope')), DEFAULTS);
  assert.deepEqual(DEFAULTS, { contextLimit: 150000, reminderMinutes: 30, panel: true });
});

test('readConfig returns defaults for broken JSON and never throws', async () => {
  const dir = await tmp();
  await writeFile(join(dir, 'config.json'), '{ broken');
  assert.deepEqual(readConfig(dir), DEFAULTS);
  await writeFile(join(dir, 'config.json'), 'null');
  assert.deepEqual(readConfig(dir), DEFAULTS);
});

test('readConfig merges a partial or partly invalid file over the defaults', async () => {
  const dir = await tmp();
  await writeFile(join(dir, 'config.json'), JSON.stringify({ contextLimit: 200000 }));
  assert.deepEqual(readConfig(dir), { contextLimit: 200000, reminderMinutes: 30, panel: true });
  await writeFile(join(dir, 'config.json'), JSON.stringify({ contextLimit: 5, reminderMinutes: 15 }));
  assert.deepEqual(readConfig(dir), { contextLimit: 150000, reminderMinutes: 15, panel: true });
});

test('writeConfig writes config.json with 0600 in a 0700 dir and round-trips', async () => {
  const dir = join(await tmp(), 'home');
  writeConfig(dir, { contextLimit: 300000, reminderMinutes: 60, panel: false });
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'config.json'), 'utf8')), { contextLimit: 300000, reminderMinutes: 60, panel: false });
  assert.equal((await stat(join(dir, 'config.json'))).mode & 0o777, 0o600);
  assert.equal((await stat(dir)).mode & 0o777, 0o700);
  assert.deepEqual(readConfig(dir), { contextLimit: 300000, reminderMinutes: 60, panel: false });
});

test('panel defaults to true for older files and writeConfig; a non-boolean is rejected or ignored', async () => {
  const dir = await tmp();
  await writeFile(join(dir, 'config.json'), JSON.stringify({ contextLimit: 150000, reminderMinutes: 30 }));
  assert.equal(readConfig(dir).panel, true);
  await writeFile(join(dir, 'config.json'), JSON.stringify({ panel: 'no' }));
  assert.equal(readConfig(dir).panel, true);
  await writeFile(join(dir, 'config.json'), JSON.stringify({ panel: false }));
  assert.equal(readConfig(dir).panel, false);
  assert.equal(writeConfig(dir, { contextLimit: 150000, reminderMinutes: 30 }).panel, true);
  assert.throws(() => writeConfig(dir, { contextLimit: 150000, reminderMinutes: 30, panel: 'si' }), /panel inválido/);
});

test('writeConfig keeps 0600 when the file already existed', async () => {
  const dir = await tmp();
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'config.json'), '{}', { mode: 0o644 });
  writeConfig(dir, { contextLimit: 100000, reminderMinutes: 1 });
  assert.equal((await stat(join(dir, 'config.json'))).mode & 0o777, 0o600);
});

test('writeConfig rejects invalid values and writes nothing', async () => {
  const dir = await tmp();
  for (const bad of [
    { contextLimit: 99999, reminderMinutes: 30 },
    { contextLimit: 150000.5, reminderMinutes: 30 },
    { contextLimit: '150000', reminderMinutes: 30 },
    { contextLimit: 150000, reminderMinutes: 0 },
    { contextLimit: 150000 },
    undefined,
  ]) assert.throws(() => writeConfig(dir, bad), /inválido/);
  await assert.rejects(stat(join(dir, 'config.json')), { code: 'ENOENT' });
});
