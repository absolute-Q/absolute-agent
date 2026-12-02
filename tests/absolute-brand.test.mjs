import test from 'node:test';
import assert from 'node:assert/strict';
import { TITLE } from '../lib/absolute-brand.mjs';

test('TITLE is the word ABSOLUTE in 5 rows of printable ASCII, at most 80 columns', () => {
  assert.equal(TITLE.length, 5);
  for (const row of TITLE) assert.match(row, /^[\x20-\x7e]+$/);
  assert.ok(Math.max(...TITLE.map((r) => r.length)) <= 80);
  assert.equal(new Set(TITLE.map((r) => r.length)).size, 1, 'rows share one width');
});

test('TITLE joins the figlet "standard" glyphs of A B S O L U T E without smushing them', () => {
  assert.equal(TITLE[0], '    _     ____   ____    ___   _      _   _  _____  _____ ');
  assert.equal(TITLE[4], '/_/   \\_\\|____/ |____/  \\___/ |_____| \\___/   |_|  |_____|');
});
