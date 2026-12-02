import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPanel } from '../web/absolute-panel.mjs';
import { TITLE } from '../lib/absolute-brand.mjs';
import { LOGO } from '../setup/logo.mjs';

const TOKEN = 'a'.repeat(48);
const get = (panel, path) =>
  new Promise((ok, fail) => {
    request({ host: '127.0.0.1', port: panel.port, path }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => ok(data));
    })
      .on('error', fail)
      .end();
  });

test('the panel page is white on black, monospace, with the Napoleon logo and the ASCII title in the header', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-panel-theme-'));
  const panel = await createPanel({ dir, cwd: '/proj/theme', token: TOKEN });
  try {
    const html = await get(panel, `/?t=${TOKEN}`);
    assert.match(html, /--bg:#000/);
    assert.match(html, /--fg:#fff/);
    assert.ok(!html.includes('prefers-color-scheme'), 'one theme, no light mode');
    assert.ok(!html.includes('system-ui'));
    assert.match(html, /monospace/);
    assert.ok(html.includes(TITLE[2]), 'ASCII title');
    assert.ok(html.includes(LOGO.split('\n')[4]), 'ASCII Napoleon');
    assert.ok(html.indexOf(TITLE[2]) < html.indexOf('id="proj"'), 'header sits above the task list heading');
  } finally {
    await panel.close();
  }
});
