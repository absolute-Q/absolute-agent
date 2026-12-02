import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../hooks/absolute-graph.mjs';
import { openStore } from '../lib/absolute-store.mjs';

const script = fileURLToPath(new URL('../hooks/absolute-graph.mjs', import.meta.url));
const tmp = () => mkdtemp(join(tmpdir(), 'abs-graph-'));
const ctx = (out) => JSON.parse(out).hookSpecificOutput.additionalContext;

async function fixture() {
  const root = await tmp();
  const w = async (rel, text) => {
    await mkdir(join(root, rel, '..'), { recursive: true });
    await writeFile(join(root, rel), text);
  };
  await w('package.json', JSON.stringify({ name: 'demo-app', main: 'src/index.mjs', bin: { demo: 'bin/demo.mjs' }, scripts: { test: 'node --test', build: 'tsc -p .' } }));
  await w('README.md', '# Demo app\n\ntext\n');
  await w('src/index.mjs', '// Entry point of the demo\nexport {};\n');
  await w('src/lib/util.mjs', '#!/usr/bin/env node\n// Helpers\n');
  await w('src/lib/deep/er/est/too-deep.mjs', 'x');
  await w('node_modules/pkg/index.js', 'x');
  await w('.git/HEAD', 'ref');
  await w('.github/workflows/ci.yml', 'on: push');
  await w('.hidden/secret.txt', 'x');
  await w('dist/out.js', 'x');
  await writeFile(join(root, 'src/blob.mjs'), Buffer.from([0x2f, 0x2f, 0x20, 0, 1, 2, 3]));
  await symlink(join(root, 'src'), join(root, 'link-to-src')).catch(() => {});
  return root;
}

test('maps the tree in ABSOLUTE/1 form with scripts, entry points and descriptions', async () => {
  const root = await fixture();
  const out = ctx(await handle({ source: 'startup', cwd: root }));
  assert.match(out, /^ABSOLUTE MAP/);
  assert.match(out, /Reply to the user in the user's language/);
  assert.match(out, /\nABSOLUTE\/1\nOBJ: demo-app \(node\)\nSTATUS: \d+ dirs, \d+ files; ext: /);
  for (const sec of ['DONE:\n-', 'PENDING:\n-', 'ARCH:', 'CMD:', 'RISK:']) assert.ok(out.includes(sec), sec);
  assert.match(out, /npm run test: node --test/);
  assert.match(out, /npm run build: tsc -p \./);
  assert.match(out, /entries: main=src\/index\.mjs, bin=bin\/demo\.mjs, README\.md/);
  assert.match(out, /index\.mjs: Entry point of the demo/);
  assert.match(out, /util\.mjs: Helpers/);
  assert.match(out, /README\.md: Demo app/);
  assert.doesNotMatch(out, /blob\.mjs: /); // binary file: no peek description
  assert.match(out, /\.github\//);
});

test('ignored directories, hidden dirs, symlinks and deep levels are absent and reported in RISK', async () => {
  const root = await fixture();
  const out = ctx(await handle({ source: 'clear', cwd: root }));
  for (const bad of ['node_modules/', '.git/', 'dist/', '.hidden/', 'link-to-src', 'secret.txt', 'too-deep']) assert.ok(!out.includes(bad), bad);
  assert.match(out, /RISK:[\s\S]*ignored: .*\.git.*node_modules/);
  assert.match(out, /RISK:[\s\S]*depth > 4 not explored/);
});

test('output is deterministic for the same tree', async () => {
  const root = await fixture();
  const a = await handle({ source: 'startup', cwd: root });
  const b = await handle({ source: 'startup', cwd: root });
  assert.equal(a, b);
});

test('a 3000 file tree stays within 9000 characters and says it was truncated', async () => {
  const root = await tmp();
  for (let m = 0; m < 400; m++) {
    const dir = join(root, `group-${m % 4}`, `module-with-long-name-${String(m).padStart(3, '0')}`, 'sub');
    await mkdir(dir, { recursive: true });
    for (let f = 0; f < 7; f++) await writeFile(join(dir, `component-file-name-${f}.mjs`), `// Component ${m}-${f}\n`);
  }
  const out = ctx(await handle({ source: 'startup', cwd: root }));
  assert.ok(out.length <= 9000, `length ${out.length}`);
  assert.match(out, /RISK:[\s\S]*ARCH truncated/);
  assert.match(out, /STATUS: \d+ dirs, 2800 files/);
});

test('prints nothing for resume and compact sources, or without source', async () => {
  const root = await fixture();
  for (const source of ['resume', 'compact', 'fork', undefined]) assert.equal(await handle({ source, cwd: root }), '');
});

test('emits valid SessionStart JSON', async () => {
  const root = await fixture();
  const parsed = JSON.parse(await handle({ source: 'startup', cwd: root }));
  assert.deepEqual(Object.keys(parsed), ['hookSpecificOutput']);
  assert.equal(parsed.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.equal(typeof parsed.hookSpecificOutput.additionalContext, 'string');
});

test('stores the map as kind map when the store works', async () => {
  const root = await fixture();
  const dir = await tmp();
  await handle({ source: 'startup', cwd: root, session_id: 'sess-1' }, dir);
  const store = await openStore(dir, { create: false });
  const rows = store.list('sess-1', { kind: 'map' });
  store.close();
  assert.equal(rows.length, 1);
  assert.match(rows[0].content, /^ABSOLUTE\/1\nOBJ: demo-app/);
});

test('a store failure does not block the output', async () => {
  const root = await fixture();
  const file = join(await tmp(), 'plain-file');
  await writeFile(file, 'x');
  const out = await handle({ source: 'startup', cwd: root, session_id: 's' }, join(file, 'sub')); // a directory below a file is unwritable
  assert.match(ctx(out), /OBJ: demo-app/);
});

test('end to end through stdin with cwd set to the fixture', async () => {
  const root = await fixture();
  const home = await tmp();
  const child = spawn(process.execPath, [script], { env: { ...process.env, ABSOLUTE_HOME: home }, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => (stdout += d));
  child.stderr.on('data', (d) => (stderr += d));
  child.stdin.end(JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', cwd: root, session_id: 'e2e' }));
  const code = await new Promise((r) => child.on('close', r));
  assert.equal(code, 0, stderr);
  assert.match(ctx(stdout), /OBJ: demo-app \(node\)/);
  const store = await openStore(home, { create: false });
  assert.equal(store.list('e2e', { kind: 'map' }).length, 1);
  store.close();
});

test('markdown files are described by the frontmatter description, else by the first heading', async () => {
  const root = await tmp();
  const w = async (rel, text) => {
    await mkdir(join(root, rel, '..'), { recursive: true });
    await writeFile(join(root, rel), text);
  };
  await w('skills/uno/SKILL.md', '---\nname: uno\ndescription: "Genera la lista de tareas activa"\n---\n\n# PASOS\n');
  await w('skills/dos/SKILL.md', `---\nname: dos\ndescription: ${'x'.repeat(150)}\n---\n# PASOS\n`);
  await w('skills/tres/SKILL.md', '---\nname: tres\ndescription: >-\n  Primera linea\n  segunda linea\n---\n# PASOS\n');
  await w('agents/rol.md', '---\nname: rol\n---\n# ROL\n');
  await w('agents/sin.md', '# ROL sin frontmatter\n');
  const out = ctx(await handle({ source: 'startup', cwd: root }));
  assert.match(out, /SKILL\.md: Genera la lista de tareas activa\n/);
  assert.match(out, new RegExp(`SKILL\\.md: ${'x'.repeat(100)}\\n`));
  assert.doesNotMatch(out, new RegExp('x'.repeat(101)));
  assert.match(out, /SKILL\.md: Primera linea segunda linea\n/);
  assert.match(out, /rol\.md: ROL\n/);
  assert.match(out, /sin\.md: ROL sin frontmatter\n/);
  assert.doesNotMatch(out, /SKILL\.md: PASOS/);
});

test('the injected header says the map is exempt from the 40-line limit but capped at 9000 characters', async () => {
  const root = await fixture();
  assert.match(ctx(await handle({ source: 'startup', cwd: root })), /40-line limit.*9000/);
});

test('without a manifest the stack is inferred from the dominant extensions', async () => {
  const stackOf = async (files) => {
    const root = await tmp();
    for (const f of files) await writeFile(join(root, f), 'x\n');
    return /\nOBJ: .*? \((.*)\)\n/.exec(ctx(await handle({ source: 'startup', cwd: root })))[1];
  };
  assert.equal(await stackOf(['a.mjs', 'b.mjs', 'c.md', 'd.py']), 'inferred: Node ESM');
  assert.equal(await stackOf(['a.js', 'b.mjs']), 'inferred: Node ESM');
  assert.equal(await stackOf(['a.py', 'b.py', 'c.md']), 'inferred: Python');
  assert.equal(await stackOf(['main.go']), 'inferred: Go');
  assert.equal(await stackOf(['lib.rs']), 'inferred: Rust');
  assert.equal(await stackOf(['a.md', 'b.md']), 'inferred: documentation');
  assert.equal(await stackOf(['a.bin']), 'stack not detected');
  assert.equal(await stackOf([]), 'stack not detected');
});

test('a manifest still wins over the extension guess', async () => {
  const root = await tmp();
  await writeFile(join(root, 'go.mod'), 'module x\n');
  await writeFile(join(root, 'a.py'), 'x\n');
  assert.match(ctx(await handle({ source: 'startup', cwd: root })), /\nOBJ: .*? \(go\)\n/);
});
