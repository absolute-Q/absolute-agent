import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, access, symlink, stat, chmod, cp } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { planInstall, install, mergeHooks, describeInstall, mcpArgs, CATEGORIES } from '../setup/install.mjs';

const exists = (p) => access(p).then(() => true, () => false);
const NOW = new Date('2026-01-02T03:04:05.678Z');
const CLAUDE = 'Claude Code';

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'abs-'));
  const src = join(dir, 'src');
  const home = join(dir, 'home');
  const cfg = join(home, '.claude');
  const abs = join(dir, 'absolute-home');
  await mkdir(join(src, 'agents'), { recursive: true });
  await mkdir(join(src, 'hooks'), { recursive: true });
  await mkdir(join(src, 'mcp'), { recursive: true });
  await writeFile(join(src, 'agents', 'abs.md'), 'abs');
  await writeFile(join(src, 'hooks', 'run.mjs'), 'x');
  await writeFile(join(src, 'mcp', 'absolute-database.mjs'), 'x');
  await writeFile(
    join(src, 'hooks', 'hooks.json'),
    JSON.stringify({ hooks: { PreCompact: [{ hooks: [{ type: 'command', command: 'node "{{ROOT}}/hooks/run.mjs"' }] }] } }),
  );
  await mkdir(join(cfg, 'agents'), { recursive: true });
  await mkdir(join(cfg, 'hooks'), { recursive: true });
  await writeFile(join(cfg, 'agents', 'ext.md'), 'external');
  await writeFile(join(cfg, 'agents', 'abs.md'), 'mine');
  await writeFile(
    join(cfg, 'settings.json'),
    JSON.stringify({ theme: 'dark', env: { KEEP: '1' }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'ext.sh' }] }] } }),
  );
  return { src, home, cfg, abs };
}

// Fake runner: records every call and never touches the real claude binary.
const fakeRun = (result = { status: 0, stdout: '', stderr: '' }) => {
  const calls = [];
  const fn = (cmd, args) => (calls.push([cmd, args]), result);
  fn.calls = calls;
  return fn;
};
const quiet = () => {
  const lines = [];
  const fn = (m) => lines.push(m);
  fn.lines = lines;
  return fn;
};

// Every install in tests gets temp dirs, a fake runner and a quiet log.
const go = (fx, opts) => install({ target: CLAUDE, home: fx.home, source: fx.src, now: NOW, absoluteDir: fx.abs, runCommand: fakeRun(), log: quiet(), ...opts });

test('planInstall maps only the copied categories to the target config dir', () => {
  assert.deepEqual(planInstall('Codex', ['agents', 'hooks', 'mcp'], '/h', '/r'), [{ from: '/r/agents', to: '/h/.codex/agents' }]);
  assert.deepEqual(CATEGORIES, ['agents', 'rules', 'skills', 'hooks', 'mcp']);
});

test('mergeHooks appends new groups and skips duplicates', () => {
  const g = { hooks: [{ type: 'command', command: 'a' }] };
  assert.deepEqual(mergeHooks({ Stop: [g] }, { Stop: [g], PreCompact: [g] }), { Stop: [g], PreCompact: [g] });
});

test('install without wipe keeps external files and settings, merges hooks with {{ROOT}} resolved, backs up', async () => {
  const fx = await fixture();
  const backup = await go(fx, { categories: ['agents', 'hooks'] });

  assert.equal(await readFile(join(fx.cfg, 'agents', 'ext.md'), 'utf8'), 'external');
  assert.equal(await readFile(join(fx.cfg, 'agents', 'abs.md'), 'utf8'), 'mine');
  assert.equal(await exists(join(fx.cfg, 'hooks', 'run.mjs')), false, 'hooks are not copied');
  const s = JSON.parse(await readFile(join(fx.cfg, 'settings.json'), 'utf8'));
  assert.equal(s.theme, 'dark');
  assert.equal(s.hooks.Stop[0].hooks[0].command, 'ext.sh');
  assert.equal(s.hooks.PreCompact[0].hooks[0].command, `node "${fx.src}/hooks/run.mjs"`);
  assert.equal(JSON.stringify(s).includes('{{'), false);
  assert.equal(JSON.parse(await readFile(join(backup, 'settings.json'), 'utf8')).hooks.PreCompact, undefined);
});

test('install with wipe removes external config only after backing it up', async () => {
  const fx = await fixture();
  const backup = await go(fx, { categories: ['agents', 'hooks'], wipe: true });

  assert.equal(await exists(join(fx.cfg, 'agents', 'ext.md')), false);
  assert.equal(await readFile(join(fx.cfg, 'agents', 'abs.md'), 'utf8'), 'abs');
  const s = JSON.parse(await readFile(join(fx.cfg, 'settings.json'), 'utf8'));
  assert.equal(s.theme, 'dark');
  assert.deepEqual(Object.keys(s.hooks), ['PreCompact']);
  assert.equal(await readFile(join(backup, 'agents', 'ext.md'), 'utf8'), 'external');
  assert.equal(JSON.parse(await readFile(join(backup, 'settings.json'), 'utf8')).hooks.Stop[0].hooks[0].command, 'ext.sh');
});

test('install does not touch categories that were not chosen', async () => {
  const fx = await fixture();
  await go(fx, { categories: ['hooks'], wipe: true });
  assert.equal(await readFile(join(fx.cfg, 'agents', 'ext.md'), 'utf8'), 'external');
});

test('install aborts without changes when settings.json is invalid', async () => {
  const fx = await fixture();
  await writeFile(join(fx.cfg, 'settings.json'), '{ broken');
  await assert.rejects(go(fx, { categories: ['agents', 'hooks'], wipe: true }), /No se tocó nada/);
  assert.equal(await readFile(join(fx.cfg, 'agents', 'ext.md'), 'utf8'), 'external');
  assert.equal((await readdir(fx.cfg)).some((n) => n.startsWith('absolute-backup')), false);
});

test('install with wipe aborts before deleting when the repo lacks a chosen category', async () => {
  const fx = await fixture();
  await mkdir(join(fx.cfg, 'skills'), { recursive: true });
  await writeFile(join(fx.cfg, 'skills', 's.md'), 'ext');
  await assert.rejects(go(fx, { categories: ['skills'], wipe: true }), /No se tocó nada/);
  assert.equal(await readFile(join(fx.cfg, 'skills', 's.md'), 'utf8'), 'ext');
});

test('install with wipe aborts before deleting when the hooks manifest is malformed', async () => {
  const fx = await fixture();
  await writeFile(join(fx.src, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { Stop: 'oops' } }));
  await assert.rejects(go(fx, { categories: ['agents', 'hooks'], wipe: true }), /No se tocó nada/);
  assert.equal(await readFile(join(fx.cfg, 'agents', 'ext.md'), 'utf8'), 'external');
});

test('install aborts when the manifest keeps an unresolved placeholder such as {{HOOKS_DIR}}', async () => {
  const fx = await fixture();
  await writeFile(join(fx.src, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: '{{HOOKS_DIR}}/x' }] }] } }));
  await assert.rejects(go(fx, { categories: ['hooks'] }), /HOOKS_DIR.*No se tocó nada/);
  assert.equal((await readdir(fx.cfg)).some((n) => n.startsWith('absolute-backup')), false);
});

test('install rejects categories outside the allowed list', async () => {
  const fx = await fixture();
  await assert.rejects(go(fx, { categories: ['../victim'], wipe: true }), /desconocida/);
});

test('install never reuses a backup directory', async () => {
  const fx = await fixture();
  const a = await go(fx, { categories: ['agents'] });
  const b = await go(fx, { categories: ['agents'] });
  assert.notEqual(a, b);
});

test('backup keeps the content behind symlinks', async () => {
  const fx = await fixture();
  await mkdir(join(fx.cfg, 'real'), { recursive: true });
  await writeFile(join(fx.cfg, 'real', 'x.md'), 'data');
  await symlink(join(fx.cfg, 'real', 'x.md'), join(fx.cfg, 'agents', 'link.md'));
  const backup = await go(fx, { categories: ['agents'], wipe: true });
  assert.equal(await readFile(join(backup, 'agents', 'link.md'), 'utf8'), 'data');
});

test('contextLimit and reminderMinutes set env keys (keeping others), config.json, and back up settings.json', async () => {
  const fx = await fixture();
  const backup = await go(fx, { categories: ['agents'], contextLimit: 200000, reminderMinutes: 15 });
  const s = JSON.parse(await readFile(join(fx.cfg, 'settings.json'), 'utf8'));
  assert.deepEqual(s.env, { KEEP: '1', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000', ABSOLUTE_REMINDER_MINUTES: '15' });
  assert.equal(s.theme, 'dark');
  assert.deepEqual(JSON.parse(await readFile(join(fx.abs, 'config.json'), 'utf8')), { contextLimit: 200000, reminderMinutes: 15, panel: true });
  assert.equal((await stat(join(fx.abs, 'config.json'))).mode & 0o777, 0o600);
  assert.equal(JSON.parse(await readFile(join(backup, 'settings.json'), 'utf8')).env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, undefined);
});

test('a partial setting merges into the existing config.json', async () => {
  const fx = await fixture();
  await go(fx, { categories: ['agents'], contextLimit: 300000, reminderMinutes: 60 });
  await go(fx, { categories: ['agents'], reminderMinutes: 15 });
  assert.deepEqual(JSON.parse(await readFile(join(fx.abs, 'config.json'), 'utf8')), { contextLimit: 300000, reminderMinutes: 15, panel: true });
});

test('Codex gets config.json but no settings env', async () => {
  const fx = await fixture();
  await go(fx, { target: 'Codex', categories: ['hooks'], reminderMinutes: 60 });
  const hooks = JSON.parse(await readFile(join(fx.home, '.codex', 'hooks.json'), 'utf8'));
  assert.equal(hooks.env, undefined);
  assert.equal(hooks.hooks.PreCompact[0].hooks[0].command, `node "${fx.src}/hooks/run.mjs"`);
  assert.deepEqual(JSON.parse(await readFile(join(fx.abs, 'config.json'), 'utf8')), { contextLimit: 150000, reminderMinutes: 60, panel: true });
});

test('invalid limits abort before touching anything', async () => {
  const fx = await fixture();
  await assert.rejects(go(fx, { categories: ['agents'], contextLimit: 50000 }), /contextLimit.*No se tocó nada/);
  assert.equal(await exists(fx.abs), false);
  assert.equal((await readdir(fx.cfg)).some((n) => n.startsWith('absolute-backup')), false);
});

test('install without limits or hooks leaves settings.json and config.json alone', async () => {
  const fx = await fixture();
  const before = await readFile(join(fx.cfg, 'settings.json'), 'utf8');
  const backup = await go(fx, { categories: ['agents'] });
  assert.equal(await readFile(join(fx.cfg, 'settings.json'), 'utf8'), before);
  assert.equal(await exists(join(backup, 'settings.json')), false);
  assert.equal(await exists(fx.abs), false);
});

test('mcp registers the server on Claude Code through the injected runner with the exact argv', async () => {
  const fx = await fixture();
  const run = fakeRun();
  const log = quiet();
  await writeFile(join(fx.home, '.claude.json'), '{"mcpServers":{}}');
  const backup = await go(fx, { categories: ['mcp'], runCommand: run, log });
  assert.deepEqual(run.calls, [['claude', ['mcp', 'add', '--scope', 'user', 'absolute-database', '--', 'node', join(fx.src, 'mcp', 'absolute-database.mjs')]]]);
  assert.deepEqual(mcpArgs(fx.src), run.calls[0][1]);
  assert.equal(await exists(join(fx.cfg, 'mcp')), false, 'mcp is not copied');
  assert.match(log.lines.join('\n'), /registrado.*claude mcp list/);
  assert.equal(await readFile(join(backup, '.claude.json'), 'utf8'), '{"mcpServers":{}}');
});

test('mcp already registered counts as success', async () => {
  const fx = await fixture();
  const log = quiet();
  await go(fx, { categories: ['mcp'], runCommand: fakeRun({ status: 1, stdout: '', stderr: 'MCP server absolute-database already exists in user config' }), log });
  assert.match(log.lines.join('\n'), /ya estaba registrado/);
});

test('mcp failure is reported, not thrown, and the install continues', async () => {
  const fx = await fixture();
  for (const result of [{ status: 2, stdout: '', stderr: 'boom' }, { status: null, error: new Error('spawn claude ENOENT') }]) {
    const log = quiet();
    await go(fx, { categories: ['agents', 'mcp'], runCommand: fakeRun(result), log });
    assert.match(log.lines.join('\n'), /No se pudo registrar el MCP.*Hazlo a mano: claude mcp add/);
    assert.equal(await readFile(join(fx.cfg, 'agents', 'abs.md'), 'utf8'), 'mine');
  }
});

test('mcp on Codex prints the manual instruction and runs nothing', async () => {
  const fx = await fixture();
  const run = fakeRun();
  const log = quiet();
  await go(fx, { target: 'Codex', categories: ['mcp'], runCommand: run, log });
  assert.equal(run.calls.length, 0);
  assert.match(log.lines.join('\n'), /Codex: registra a mano.*absolute-database/);
});

test('describeInstall lists what would be copied, registered and configured', () => {
  const text = describeInstall({
    target: CLAUDE, categories: ['agents', 'hooks', 'mcp'], wipe: true, contextLimit: 100000, reminderMinutes: 60,
    home: '/h', source: '/r', absoluteDir: '/a',
  }).join('\n');
  for (const part of [
    'Copiar /r/agents -> /h/.claude/agents',
    'Registrar hooks de /r/hooks/hooks.json en /h/.claude/settings.json',
    'claude mcp add --scope user absolute-database -- node /r/mcp/absolute-database.mjs',
    'CLAUDE_CODE_AUTO_COMPACT_WINDOW=100000',
    'ABSOLUTE_REMINDER_MINUTES=60',
    '/a/config.json',
    'Se eliminará el contenido actual de: agents',
  ]) assert.ok(text.includes(part), `falta: ${part}`);
});

test('backup keeps everything when the tree has a dangling symlink, then the wipe proceeds', async () => {
  const fx = await fixture();
  await symlink(join(fx.cfg, 'does-not-exist'), join(fx.cfg, 'agents', 'a-dangling.md'));
  await writeFile(join(fx.cfg, 'agents', 'z-late.md'), 'late');
  const backup = await go(fx, { categories: ['agents'], wipe: true });
  assert.equal(await readFile(join(backup, 'agents', 'ext.md'), 'utf8'), 'external');
  assert.equal(await readFile(join(backup, 'agents', 'z-late.md'), 'utf8'), 'late');
  assert.equal(await exists(join(fx.cfg, 'agents', 'ext.md')), false);
});

test('an unreadable file aborts the install before anything is deleted', { skip: process.getuid?.() === 0 }, async () => {
  const fx = await fixture();
  await chmod(join(fx.cfg, 'agents', 'ext.md'), 0o000);
  try {
    await assert.rejects(go(fx, { categories: ['agents'], wipe: true }), /EACCES/);
    await chmod(join(fx.cfg, 'agents', 'ext.md'), 0o600);
    assert.equal(await readFile(join(fx.cfg, 'agents', 'ext.md'), 'utf8'), 'external');
    assert.equal(await readFile(join(fx.cfg, 'agents', 'abs.md'), 'utf8'), 'mine');
  } finally {
    await chmod(join(fx.cfg, 'agents', 'ext.md'), 0o600);
  }
});

test('{{ROOT}} is shell-escaped and not subject to replacement patterns', async () => {
  const fx = await fixture();
  const weird = join(dirname(fx.src), 'we ird"q$HOME`id`$&$1');
  await cp(fx.src, weird, { recursive: true });
  await go(fx, { categories: ['hooks'], source: weird });
  const s = JSON.parse(await readFile(join(fx.cfg, 'settings.json'), 'utf8'));
  const command = s.hooks.PreCompact[0].hooks[0].command;
  assert.ok(command.startsWith('node "'));
  const r = spawnSync('sh', ['-c', `printf %s ${command.slice('node '.length)}`], { encoding: 'utf8' });
  assert.equal(r.stdout, `${weird}/hooks/run.mjs`);
});

test('claude mcp add runs with HOME set to the injected home', async () => {
  const fx = await fixture();
  const seen = [];
  const spawn = (cmd, args, options) => (seen.push({ cmd, args, options }), { status: 0, stdout: '', stderr: '' });
  await install({ target: CLAUDE, categories: ['mcp'], home: fx.home, source: fx.src, now: NOW, absoluteDir: fx.abs, log: quiet(), spawn });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].cmd, 'claude');
  assert.equal(seen[0].options.env.HOME, fx.home);
  assert.deepEqual(seen[0].args, mcpArgs(fx.src));
  assert.notEqual(seen[0].options.env.HOME, process.env.HOME);
});

// --- ABSOLUTE-owned hooks are replaced, never duplicated ---
const abs = (root, name, timeout = 10) => ({ type: 'command', command: `node "${root}/hooks/absolute-${name}.mjs"`, timeout });
async function absManifest(fx, timeout = 10) {
  const h = (name) => [{ hooks: [{ type: 'command', command: `node "{{ROOT}}/hooks/absolute-${name}.mjs"`, timeout }] }];
  await writeFile(join(fx.src, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { PreCompact: h('compact'), SessionStart: h('resume') } }));
}
const readSettings = async (fx) => JSON.parse(await readFile(join(fx.cfg, 'settings.json'), 'utf8'));
const commands = (s, event) => s.hooks[event].flatMap((g) => g.hooks.map((x) => x.command));

test('re-running the installer leaves exactly one set of ABSOLUTE hooks', async () => {
  const fx = await fixture();
  await absManifest(fx);
  await go(fx, { categories: ['hooks'] });
  const once = await readSettings(fx);
  await go(fx, { categories: ['hooks'] });
  assert.deepEqual(await readSettings(fx), once);
  assert.equal(once.hooks.PreCompact.length, 1);
});

test('installing from a moved clone or after a manifest change replaces the old entries', async () => {
  const fx = await fixture();
  await absManifest(fx);
  await go(fx, { categories: ['hooks'] });
  const moved = join(dirname(fx.src), 'moved clone');
  await cp(fx.src, moved, { recursive: true });
  await absManifest({ src: moved }, 25);
  await go(fx, { categories: ['hooks'], source: moved });
  const s = await readSettings(fx);
  assert.deepEqual(s.hooks.PreCompact, [{ hooks: [abs(moved, 'compact', 25)] }]);
  assert.deepEqual(s.hooks.SessionStart, [{ hooks: [abs(moved, 'resume', 25)] }]);
  assert.equal(JSON.stringify(s).includes(fx.src), false, 'no stale path survives');
});

test('foreign hooks and groups keep their content and order around the ABSOLUTE ones', async () => {
  const fx = await fixture();
  await absManifest(fx);
  const foreign = (c) => ({ hooks: [{ type: 'command', command: c }] });
  const mixed = { matcher: 'Bash', hooks: [{ type: 'command', command: 'before.sh' }, abs('/old', 'compact'), { type: 'command', command: 'after.sh' }] };
  const before = { theme: 'dark', hooks: {
    Stop: [foreign('ext.sh')],
    PreCompact: [foreign('first.sh'), mixed, { hooks: [abs('/old', 'compact')] }, foreign('last.sh')],
  } };
  await writeFile(join(fx.cfg, 'settings.json'), JSON.stringify(before));
  await go(fx, { categories: ['hooks'] });
  const s = await readSettings(fx);
  assert.deepEqual(s.hooks.Stop, before.hooks.Stop);
  assert.deepEqual(s.hooks.PreCompact, [
    foreign('first.sh'),
    { matcher: 'Bash', hooks: [{ type: 'command', command: 'before.sh' }, { type: 'command', command: 'after.sh' }] },
    foreign('last.sh'),
    { hooks: [abs(fx.src, 'compact')] },
  ]);
  assert.equal(s.theme, 'dark');
});

test('mergeHooks recognizes ABSOLUTE hooks by script name, tolerant of quoting and path style', () => {
  const owned = ['node /a/hooks/absolute-resume.mjs', "node '/a b/hooks/absolute-resume.mjs'", 'node "C:\\a\\hooks\\absolute-resume.mjs"'];
  for (const command of owned) {
    const out = mergeHooks({ SessionStart: [{ hooks: [{ type: 'command', command }] }] }, {});
    assert.equal(out.SessionStart, undefined, command);
  }
  const keep = { hooks: [{ type: 'command', command: 'node /a/hooks/other-absolute-x.mjs' }, { type: 'command', command: 'node /a/absolute-x.mjs' }] };
  assert.deepEqual(mergeHooks({ Stop: [keep] }, {}), { Stop: [keep] });
});

test('wipe with stale ABSOLUTE entries still leaves only the new set', async () => {
  const fx = await fixture();
  await absManifest(fx);
  await writeFile(join(fx.cfg, 'settings.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'ext.sh' }] }], PreCompact: [{ hooks: [abs('/old', 'compact')] }] } }));
  await go(fx, { categories: ['hooks'], wipe: true });
  const s = await readSettings(fx);
  assert.deepEqual(Object.keys(s.hooks).sort(), ['PreCompact', 'SessionStart']);
  assert.deepEqual(commands(s, 'PreCompact'), [`node "${fx.src}/hooks/absolute-compact.mjs"`]);
});

test('a foreign hooks/absolute-lint.mjs survives install; real ABSOLUTE entries are still replaced after a clone move', async () => {
  const fx = await fixture();
  await absManifest(fx);
  const foreignCmd = 'node /home/u/mytool/hooks/absolute-lint.mjs';
  const foreign = { hooks: [{ type: 'command', command: foreignCmd }] };
  await writeFile(join(fx.cfg, 'settings.json'), JSON.stringify({ hooks: { PreCompact: [foreign, { hooks: [abs('/old', 'compact')] }], Stop: [foreign] } }));
  await go(fx, { categories: ['hooks'] });
  let s = await readSettings(fx);
  assert.deepEqual(s.hooks.Stop, [foreign]);
  assert.deepEqual(s.hooks.PreCompact, [foreign, { hooks: [abs(fx.src, 'compact')] }]);
  await go(fx, { categories: ['hooks'], wipe: false });
  s = await readSettings(fx);
  assert.deepEqual(commands(s, 'PreCompact'), [foreignCmd, abs(fx.src, 'compact').command]);
});

test('mergeHooks owns exactly the manifest basenames plus the historical ABSOLUTE names', () => {
  const cmd = (name) => ({ hooks: [{ type: 'command', command: `node "/x/hooks/absolute-${name}.mjs"` }] });
  const existing = { Stop: [cmd('lint'), cmd('newhook'), cmd('capture')] };
  const out = mergeHooks(existing, { Stop: [{ hooks: [{ type: 'command', command: 'node "/y/hooks/absolute-newhook.mjs"' }] }] });
  assert.deepEqual(out.Stop.map((g) => g.hooks[0].command), ['node "/x/hooks/absolute-lint.mjs"', 'node "/y/hooks/absolute-newhook.mjs"']);
});

// Clean install: wipe on Claude Code also disables plugins and removes foreign user-scope MCP servers.
async function withClaudeJson(fx, extra = {}) {
  await writeFile(join(fx.cfg, 'settings.json'), JSON.stringify({ theme: 'dark', enabledPlugins: { 'p@m': true, 'q@m': true } }));
  await writeFile(join(fx.home, '.claude.json'), JSON.stringify({ userID: 'u', mcpServers: { ext1: { command: 'a' }, 'absolute-database': { command: 'b' }, ext2: { command: 'c' } }, ...extra }));
}
const removed = (run) => run.calls.filter(([, a]) => a[0] === 'mcp' && a[1] === 'remove').map(([, a]) => a.at(-1));

test('clean install: wipe backs up settings and .claude.json, disables plugins, removes foreign MCP servers', async () => {
  const fx = await fixture();
  await withClaudeJson(fx);
  const run = fakeRun();
  const backup = await go(fx, { categories: ['agents'], wipe: true, runCommand: run });
  const s = await readSettings(fx);
  assert.deepEqual(s.enabledPlugins, {});
  assert.equal(s.theme, 'dark');
  assert.deepEqual(removed(run), ['ext1', 'ext2']);
  assert.ok(run.calls.every(([c, a]) => c === 'claude' && a.includes('--scope') && a.includes('user') || a[1] !== 'remove'));
  assert.deepEqual(JSON.parse(await readFile(join(backup, 'settings.json'), 'utf8')).enabledPlugins, { 'p@m': true, 'q@m': true });
  assert.equal(JSON.parse(await readFile(join(backup, '.claude.json'), 'utf8')).mcpServers.ext1.command, 'a');
});

test('clean install is off without wipe and for Codex', async () => {
  const fx = await fixture();
  await withClaudeJson(fx);
  const run = fakeRun();
  await go(fx, { categories: ['agents'], wipe: false, runCommand: run });
  assert.deepEqual((await readSettings(fx)).enabledPlugins, { 'p@m': true, 'q@m': true });
  assert.deepEqual(removed(run), []);
  await go(fx, { target: 'Codex', categories: ['agents'], wipe: true, runCommand: run });
  assert.deepEqual(removed(run), []);
});

test('clean install aborts before deleting when .claude.json is unreadable', async () => {
  const fx = await fixture();
  await withClaudeJson(fx);
  await writeFile(join(fx.home, '.claude.json'), '{ not json');
  await assert.rejects(go(fx, { categories: ['agents'], wipe: true }), /No se tocó nada/);
  assert.equal(await readFile(join(fx.cfg, 'agents', 'ext.md'), 'utf8'), 'external');
  assert.deepEqual((await readSettings(fx)).enabledPlugins, { 'p@m': true, 'q@m': true });
});

test('clean install keeps going and reports when a server cannot be removed', async () => {
  const fx = await fixture();
  await withClaudeJson(fx);
  const log = quiet();
  const run = (cmd, args) => (args[1] === 'remove' && args.at(-1) === 'ext1' ? { status: 1, stdout: '', stderr: 'boom' } : { status: 0, stdout: '', stderr: '' });
  await go(fx, { categories: ['agents'], wipe: true, runCommand: run, log });
  assert.match(log.lines.join('\n'), /ext1.*boom/s);
});

test('describeInstall announces plugins and MCP cleanup only for a Claude Code wipe', () => {
  const base = { categories: ['agents'], home: '/h', source: '/r', absoluteDir: '/a' };
  assert.match(describeInstall({ ...base, target: CLAUDE, wipe: true }).join('\n'), /plugins.*MCP/is);
  assert.doesNotMatch(describeInstall({ ...base, target: CLAUDE, wipe: false }).join('\n'), /plugins/i);
  assert.doesNotMatch(describeInstall({ ...base, target: 'Codex', wipe: true }).join('\n'), /plugins/i);
});
