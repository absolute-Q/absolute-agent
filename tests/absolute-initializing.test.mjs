import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
const fake = { ensurePanel: async () => ({ url: URL_OK, reused: false, port: 43210 }) };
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
  assert.ok((await prompt(undefined, { ensurePanel: async () => { throw new Error('x'.repeat(500)); } })).length <= 9000);
});

test('the prompt has every section, in order', async () => {
  const p = await prompt();
  const at = ['ACTIVACIÓN', '\nPANEL\n', 'ENTREVISTA', 'TABLA TIPO', '\nGOAL\n', 'DELEGACIÓN', 'RECORDATORIOS', 'REGLAS'].map((s) => p.indexOf(s));
  assert.ok(at.every((i) => i >= 0), `falta una sección: ${at}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
});

test('the interview keeps its question order and the GOAL block its fields', async () => {
  const p = await prompt();
  const q = ['1. TEMA', '2. TIPO', '3. ALCANCE', '4. SKILLS', '5. INTENSIDAD', '6. TERMINADO'].map((s) => p.indexOf(s));
  assert.ok(q.every((i) => i >= 0));
  assert.deepEqual([...q].sort((a, b) => a - b), q);
  for (const f of ['OBJ:', 'ALCANCE:', 'FUERA:', 'HECHO CUANDO:', 'SKILLS:', 'AGENTES:', 'INTENSIDAD:', 'AskUserQuestion', 'absolute-architect']) {
    assert.ok(p.includes(f), `falta ${f}`);
  }
});

test('every skill and agent named in the TABLA exists in the repo', async () => {
  const table = (await prompt()).split('TABLA TIPO')[1].split('\nGOAL\n')[0];
  for (const name of new Set(table.match(/absolute-[a-z]+/g))) {
    const isAgent = ['absolute-architect', 'absolute-fullstack', 'absolute-devops', 'absolute-pentester', 'absolute-analist'].includes(name);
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

test('RECORDATORIOS carries the cron prompt with the placeholder replaced by the default', async () => {
  const p = await prompt(join(home, 'empty'));
  assert.ok(!p.includes('{{REMINDER_MINUTES}}'));
  const sec = p.split('RECORDATORIOS')[1].split('\nREGLAS\n')[0];
  assert.ok(sec.includes('CronCreate') && sec.includes('cada 30 minutos'));
  assert.ok(sec.includes('ABSOLUTE RECORDATORIO: si hay una tarea en curso desde hace más de 30 minutos, escribe un minirecordatorio y un resumen breve de lo pendiente en ABSOLUTE/1 y guárdalos con reminder_add del MCP absolute-database. Sin tarea en curso, no hagas nada.'));
  assert.ok(sec.includes('caducan a los 30 días') && sec.includes('Si CronCreate no está disponible'));
});

test('the reminder interval falls back to config.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-init-cfg-'));
  await writeFile(join(dir, 'config.json'), JSON.stringify({ contextLimit: 150000, reminderMinutes: 45 }));
  const p = await prompt(dir);
  assert.ok(p.includes('cada 45 minutos') && p.includes('más de 45 minutos'));
});

test('ABSOLUTE_REMINDER_MINUTES overrides config.json; an invalid value is ignored', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-init-env-'));
  await writeFile(join(dir, 'config.json'), JSON.stringify({ contextLimit: 150000, reminderMinutes: 45 }));
  try {
    process.env.ABSOLUTE_REMINDER_MINUTES = '15';
    assert.ok((await prompt(dir)).includes('cada 15 minutos'));
    for (const bad of ['0', 'abc', '-5', '1.5', '']) {
      process.env.ABSOLUTE_REMINDER_MINUTES = bad;
      assert.ok((await prompt(dir)).includes('cada 45 minutos'), `valor ${bad}`);
    }
  } finally {
    delete process.env.ABSOLUTE_REMINDER_MINUTES;
  }
});

test('PANEL carries the live link, tells the agent to show it, and systemMessage repeats it', async () => {
  const out = JSON.parse(await handle({ source: 'startup', cwd: '/proj/x' }, join(home, 'p1'), fake));
  const p = out.hookSpecificOutput.additionalContext;
  assert.ok(!p.includes('{{PANEL}}'));
  const sec = p.split('\nPANEL\n')[1].split('\nENTREVISTA\n')[0];
  assert.ok(sec.includes(`Panel de tareas en vivo: ${URL_OK}. Muéstrale este enlace al usuario en tu primera respuesta: ahí se dibuja la lista de tareas activa y se completan las pendientes. Lo genera código, no tú.`));
  assert.equal(out.systemMessage, `ABSOLUTE panel: ${URL_OK}`);
});

test('ensurePanel receives the session cwd and the config dir; without cwd it uses process.cwd()', async () => {
  const seen = [];
  const spy = { ensurePanel: async (a) => (seen.push(a), { url: URL_OK, reused: true, port: 1 }) };
  await handle({ source: 'startup', cwd: '/proj/x' }, join(home, 'p2'), spy);
  await handle({ source: 'clear' }, join(home, 'p2'), spy);
  assert.deepEqual(seen.map((a) => [a.cwd, a.dir]), [['/proj/x', join(home, 'p2')], [process.cwd(), join(home, 'p2')]]);
});

test('a panel failure never blocks the hook: "Panel no disponible" and no systemMessage', async () => {
  const out = JSON.parse(await handle({ source: 'startup' }, join(home, 'p3'), { ensurePanel: async () => { throw new Error('el panel no arrancó a tiempo'); } }));
  const p = out.hookSpecificOutput.additionalContext;
  assert.ok(p.includes('Panel no disponible: el panel no arrancó a tiempo.'));
  assert.ok(!p.includes('Panel de tareas en vivo') && !p.includes('{{PANEL}}'));
  assert.equal(out.systemMessage, undefined);
  assert.ok(p.includes('ENTREVISTA') && p.includes('REGLAS'));
});

test('replacement patterns ($&, $\', $`) in a panel error message reach the prompt literally', async () => {
  const msg = "a$&b$'c$`d$$e";
  const out = JSON.parse(await handle({ source: 'startup' }, join(home, 'p4'), { ensurePanel: async () => { throw new Error(msg); } }));
  const p = out.hookSpecificOutput.additionalContext;
  assert.ok(p.includes(`Panel no disponible: ${msg}.`), 'el mensaje debe aparecer literal');
  assert.ok(p.includes('ENTREVISTA') && p.includes('REGLAS'));
});

test('config.panel false skips the panel entirely', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abs-init-off-'));
  await writeFile(join(dir, 'config.json'), JSON.stringify({ contextLimit: 150000, reminderMinutes: 30, panel: false }));
  const out = JSON.parse(await handle({ source: 'startup' }, dir, { ensurePanel: async () => assert.fail('no debe llamarse') }));
  assert.ok(out.hookSpecificOutput.additionalContext.includes('Panel no disponible: desactivado en la configuración.'));
  assert.equal(out.systemMessage, undefined);
});

test('the TABLA lists testing for feat and fix, tasks for plan; REGLAS routes work through the task list', async () => {
  const p = await prompt();
  const line = (k) => p.split('\n').find((l) => l.startsWith(`- ${k} ->`));
  assert.ok(line('feat').includes('absolute-testing') && line('fix').includes('absolute-testing'));
  assert.ok(line('plan').includes('absolute-tasks'));
  const rules = p.split('\nREGLAS\n')[1];
  assert.ok(rules.includes('task_list') && rules.includes('task_add') && rules.includes('task_update') && rules.includes('absolute-task'));
});
