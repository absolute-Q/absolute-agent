import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { handle } from '../hooks/absolute-initializing.mjs';

// Never read the real ~/.absolute or the caller's reminder env.
const home = await mkdtemp(join(tmpdir(), 'abs-init-'));
process.env.ABSOLUTE_HOME = home;
delete process.env.ABSOLUTE_REMINDER_MINUTES;
const script = fileURLToPath(new URL('../hooks/absolute-initializing.mjs', import.meta.url));
const root = fileURLToPath(new URL('..', import.meta.url));
const ctx = (out) => JSON.parse(out).hookSpecificOutput;
// Fake panel: no test of this file may start a real panel process.
const URL_OK = 'http://127.0.0.1:43210/?t=' + 'ab'.repeat(24);
// Guide: tests never depend on the real docs/absolute-flow.pdf; they inject a temp fixture (present) or a missing path (absent).
const NO_GUIDE = join(home, 'missing', 'absolute-flow.pdf');
const GUIDE = join(home, 'absolute-flow.pdf');
writeFileSync(GUIDE, '%PDF-1.4 fixture');
const fake = { ensurePanel: async () => ({ url: URL_OK, reused: false, port: 43210 }), guidePath: NO_GUIDE };
const prompt = async (dir, deps = fake) => ctx(await handle({ source: 'startup' }, dir, deps)).additionalContext;

test('emits SessionStart additionalContext on startup and clear', async () => {
  for (const source of ['startup', 'clear']) {
    const out = ctx(await handle({ source }, undefined, fake));
    assert.equal(out.hookEventName, 'SessionStart');
    assert.ok(out.additionalContext.length > 0);
  }
});

test('prints nothing on resume, compact, fork or a missing source', async () => {
  for (const source of ['resume', 'compact', 'fork', undefined]) assert.equal(await handle({ source }), '');
});

test('the prompt fits the 9000-character cap, with and without a panel link', async () => {
  assert.ok((await prompt()).length <= 9000);
  assert.ok((await prompt(undefined, { ...fake, ensurePanel: async () => { throw new Error('x'.repeat(500)); } })).length <= 9000);
  assert.ok((await prompt(undefined, { ...fake, guidePath: GUIDE })).length <= 9000);
});

test('the prompt has every section, in order', async () => {
  const p = await prompt();
  const at = ['ACTIVATION', '\nGUIDE\n', '\nPANEL\n', 'INTERVIEW', 'TYPE TABLE', '\nGOAL\n', 'DELEGATION', 'REMINDERS', 'RULES'].map((s) => p.indexOf(s));
  assert.ok(at.every((i) => i >= 0), `missing section: ${at}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
});

test('the interview keeps its question order and the GOAL block its fields', async () => {
  const p = await prompt();
  const q = ['1. TOPIC', '2. TYPE', '3. SCOPE', '4. SKILLS', '5. MODEL', '6. EFFORT', '7. SUBAGENTS', '8. ULTRACODE', '9. DONE WHEN'].map((s) => p.indexOf(s));
  assert.ok(q.every((i) => i >= 0));
  assert.deepEqual([...q].sort((a, b) => a - b), q);
  for (const f of ['OBJ:', 'SCOPE:', 'OUT:', 'DONE WHEN:', 'SKILLS:', 'AGENTS:', 'MODEL:', 'EFFORT:', 'SUBAGENTS:', 'ULTRACODE:', 'AskUserQuestion', 'absolute-architect']) {
    assert.ok(p.includes(f), `missing ${f}`);
  }
});

test('every skill and agent named in the TYPE TABLE exists in the repo', async () => {
  const table = (await prompt()).split('TYPE TABLE')[1].split('\nGOAL\n')[0];
  for (const name of new Set(table.match(/absolute-[a-z]+/g))) {
    const isAgent = ['absolute-architect', 'absolute-fullstack', 'absolute-devops', 'absolute-pentester', 'absolute-analist', 'absolute-writer'].includes(name);
    await access(`${root}/${isAgent ? `agents/${name}.md` : `skills/${name}/SKILL.md`}`);
  }
});

test('works end to end through stdin and fails with exit 1 on empty input', () => {
  // panel:false in this config so the child never starts a real panel.
  const off = join(home, 'e2e');
  mkdirSync(off, { recursive: true });
  writeFileSync(join(off, 'config.json'), JSON.stringify({ contextLimit: 150000, reminderMinutes: 30, panel: false }));
  const run = (input) => spawnSync('node', [script], { input, encoding: 'utf8', env: { ...process.env, ABSOLUTE_HOME: off } });
  const ok = run(JSON.stringify({ source: 'startup' }));
  assert.equal(ok.status, 0);
  assert.equal(JSON.parse(ok.stdout).hookSpecificOutput.hookEventName, 'SessionStart');
  assert.equal(run(JSON.stringify({ source: 'resume' })).stdout, '');
  assert.equal(run('').status, 1);
});

test('hooks.json registers the new hook and keeps the existing ones', async () => {
  const raw = await readFile(new URL('../hooks/hooks.json', import.meta.url), 'utf8');
  const { hooks } = JSON.parse(raw);
  const cmds = (event) => hooks[event].flatMap((g) => g.hooks.map((h) => h.command));
  assert.ok(cmds('SessionStart').some((c) => c.includes('absolute-initializing.mjs')));
  assert.ok(cmds('SessionStart').some((c) => c.includes('absolute-resume.mjs')));
  assert.ok(cmds('PreCompact').some((c) => c.includes('absolute-compact.mjs')));
  assert.ok(cmds('PostCompact').some((c) => c.includes('absolute-compact.mjs')));
  assert.ok(raw.includes('{{ROOT}}'));
});

test('REMINDERS carries the cron prompt with the placeholder replaced by the default', async () => {
  const p = await prompt(join(home, 'empty'));
  assert.ok(!p.includes('{{REMINDER_MINUTES}}'));
  const sec = p.split('REMINDERS')[1].split('\nRULES\n')[0];
  assert.ok(sec.includes('CronCreate') && sec.includes('every 30 minutes'));
  assert.ok(sec.includes('ABSOLUTE REMINDER: if a task has been in progress for more than 30 minutes, write a mini reminder and a short summary of what is pending in ABSOLUTE/1 and save them with reminder_add of the absolute-database MCP. With no task in progress, do nothing.'));
  assert.ok(sec.includes('expire after 30 days') && sec.includes('If CronCreate is not available'));
});

test('the reminder interval falls back to config.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-init-cfg-'));
  await writeFile(join(dir, 'config.json'), JSON.stringify({ contextLimit: 150000, reminderMinutes: 45 }));
  const p = await prompt(dir);
  assert.ok(p.includes('every 45 minutes') && p.includes('more than 45 minutes'));
});

test('ABSOLUTE_REMINDER_MINUTES overrides config.json; an invalid value is ignored', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-init-env-'));
  await writeFile(join(dir, 'config.json'), JSON.stringify({ contextLimit: 150000, reminderMinutes: 45 }));
  try {
    process.env.ABSOLUTE_REMINDER_MINUTES = '15';
    assert.ok((await prompt(dir)).includes('every 15 minutes'));
    for (const bad of ['0', 'abc', '-5', '1.5', '']) {
      process.env.ABSOLUTE_REMINDER_MINUTES = bad;
      assert.ok((await prompt(dir)).includes('every 45 minutes'), `value ${bad}`);
    }
  } finally {
    delete process.env.ABSOLUTE_REMINDER_MINUTES;
  }
});

test('PANEL carries the live link, tells the agent to show it, and systemMessage repeats it', async () => {
  const out = JSON.parse(await handle({ source: 'startup', cwd: '/proj/x' }, join(home, 'p1'), fake));
  const p = out.hookSpecificOutput.additionalContext;
  assert.ok(!p.includes('{{PANEL}}'));
  const sec = p.split('\nPANEL\n')[1].split('\nINTERVIEW\n')[0];
  assert.ok(sec.includes(`Live task panel: ${URL_OK}. Show this link to the user in your first reply: it draws the active task list and lets the user complete the pending ones. Code generates it, not you.`));
  assert.equal(out.systemMessage, `ABSOLUTE listo: escribí cualquier mensaje para iniciar. Panel: ${URL_OK}`);
});

test('ensurePanel receives the session cwd and the config dir; without cwd it uses process.cwd()', async () => {
  const seen = [];
  const spy = { ensurePanel: async (a) => (seen.push(a), { url: URL_OK, reused: true, port: 1 }) };
  await handle({ source: 'startup', cwd: '/proj/x' }, join(home, 'p2'), spy);
  await handle({ source: 'clear' }, join(home, 'p2'), spy);
  assert.deepEqual(seen.map((a) => [a.cwd, a.dir]), [['/proj/x', join(home, 'p2')], [process.cwd(), join(home, 'p2')]]);
});

test('a panel failure never blocks the hook: "Panel unavailable" and no systemMessage', async () => {
  const out = JSON.parse(await handle({ source: 'startup' }, join(home, 'p3'), { ...fake, ensurePanel: async () => { throw new Error('the panel did not start in time'); } }));
  const p = out.hookSpecificOutput.additionalContext;
  assert.ok(p.includes('Panel unavailable: the panel did not start in time.'));
  assert.ok(!p.includes('Live task panel') && !p.includes('{{PANEL}}'));
  assert.equal(out.systemMessage, undefined);
  assert.ok(p.includes('INTERVIEW') && p.includes('RULES'));
});

test('replacement patterns ($&, $\', $`) in a panel error message reach the prompt literally', async () => {
  const msg = "a$&b$'c$`d$$e";
  const out = JSON.parse(await handle({ source: 'startup' }, join(home, 'p4'), { ...fake, ensurePanel: async () => { throw new Error(msg); } }));
  const p = out.hookSpecificOutput.additionalContext;
  assert.ok(p.includes(`Panel unavailable: ${msg}.`), 'the message must appear literally');
  assert.ok(p.includes('INTERVIEW') && p.includes('RULES'));
});

test('config.panel false skips the panel entirely', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-init-off-'));
  await writeFile(join(dir, 'config.json'), JSON.stringify({ contextLimit: 150000, reminderMinutes: 30, panel: false }));
  const out = JSON.parse(await handle({ source: 'startup' }, dir, { ...fake, ensurePanel: async () => assert.fail('must not be called') }));
  assert.ok(out.hookSpecificOutput.additionalContext.includes('Panel unavailable: disabled in the configuration.'));
  assert.equal(out.systemMessage, undefined);
});

test('the TYPE TABLE lists testing for feat and fix, tasks for plan; RULES routes work through the task list', async () => {
  const p = await prompt();
  const line = (k) => p.split('\n').find((l) => l.startsWith(`- ${k} ->`));
  assert.ok(line('feat').includes('absolute-testing') && line('fix').includes('absolute-testing'));
  assert.ok(line('plan').includes('absolute-tasks'));
  const rules = p.split('\nRULES\n')[1];
  assert.ok(rules.includes('task_list') && rules.includes('task_add') && rules.includes('task_update') && rules.includes('absolute-task'));
});

test('the interview asks model, effort, subagents and ultracode; INTENSIDAD is gone; the real limit is stated', async () => {
  const p = await prompt();
  for (const f of ['MODEL', 'EFFORT', 'SUBAGENTS', 'ULTRACODE']) assert.ok(p.includes(f), f);
  assert.ok(!p.includes('INTENSIDAD'));
  assert.ok(p.includes('/model and /effort') && p.includes('Agent tool'));
  assert.ok(p.includes('MODEL inherit, EFFORT default, SUBAGENTS 3, ULTRACODE no'));
  const goal = p.split('```\nGOAL\n')[1].split('\n```')[0];
  const keys = goal.split('\n').filter((l) => /^[A-Z ]+:/.test(l)).map((l) => l.split(':')[0]);
  assert.deepEqual(keys, ['OBJ', 'SCOPE', 'OUT', 'DONE WHEN', 'SKILLS', 'AGENTS', 'MODEL', 'EFFORT', 'SUBAGENTS', 'ULTRACODE']);
});

test('the prompt starts with the ABSOLUTE INIT marker, tells the agent to reply in the user language and has no Spanish prose left', async () => {
  const p = await prompt();
  assert.ok(p.startsWith('ABSOLUTE INIT\n'));
  assert.match(p, /Reply to the user in the user's language/);
  for (const old of ['ACTIVACIÓN', 'ENTREVISTA', 'DELEGACIÓN', 'RECORDATORIO', 'TERMINADO', 'HECHO CUANDO']) assert.ok(!p.includes(old), old);
  assert.ok(!p.includes('{{'));
});

test('guide present: the prompt carries the file:// link and the instruction; systemMessage lists panel and guide', async () => {
  const out = JSON.parse(await handle({ source: 'startup' }, join(home, 'g1'), { ...fake, guidePath: GUIDE }));
  const url = pathToFileURL(GUIDE).href;
  const p = out.hookSpecificOutput.additionalContext;
  assert.ok(p.split('\nGUIDE\n')[1].split('\nPANEL\n')[0].includes(`Usage guide (PDF): ${url}. Show this link to the user in your first reply.`));
  assert.ok(url.startsWith('file://'));
  assert.ok(!p.includes('{{GUIDE}}'));
  assert.equal(out.systemMessage, `ABSOLUTE listo: escribí cualquier mensaje para iniciar. Panel: ${URL_OK} · Guía (PDF): ${url}`);
});

test('guide absent: the prompt says it is unavailable and never keeps the placeholder', async () => {
  const out = JSON.parse(await handle({ source: 'startup' }, join(home, 'g2'), fake));
  const p = out.hookSpecificOutput.additionalContext;
  assert.ok(!p.includes('{{GUIDE}}') && !p.includes('file://'));
  assert.ok(p.includes('Usage guide unavailable'));
  assert.equal(out.systemMessage, `ABSOLUTE listo: escribí cualquier mensaje para iniciar. Panel: ${URL_OK}`);
});

test('systemMessage parts: guide only when the panel is unavailable; none when neither exists', async () => {
  const noPanel = { ...fake, ensurePanel: async () => { throw new Error('boom'); } };
  const url = pathToFileURL(GUIDE).href;
  const only = JSON.parse(await handle({ source: 'startup' }, join(home, 'g3'), { ...noPanel, guidePath: GUIDE }));
  assert.equal(only.systemMessage, `ABSOLUTE listo: escribí cualquier mensaje para iniciar. Guía (PDF): ${url}`);
  const none = JSON.parse(await handle({ source: 'startup' }, join(home, 'g4'), noPanel));
  assert.equal(none.systemMessage, undefined);
});
