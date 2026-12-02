import test from 'node:test';
import assert from 'node:assert/strict';
import { LOGO } from '../setup/logo.mjs';

test('logo is plain printable ASCII that fits an 80 column terminal', () => {
  const lines = LOGO.split('\n');
  assert.ok(lines.length >= 10 && lines.length <= 30, `rows: ${lines.length}`);
  for (const l of lines) {
    assert.match(l, /^[\x20-\x7e]*$/, `non printable ASCII in: ${l}`);
    assert.ok(l.length <= 80, `line too wide (${l.length}): ${l}`);
  }
});

test('logo draws a filled shape without trailing spaces', () => {
  const lines = LOGO.split('\n');
  assert.ok(lines.filter((l) => l.length > 0).length >= 10);
  assert.ok(lines.every((l) => l === l.trimEnd()));
});
