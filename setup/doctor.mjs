#!/usr/bin/env node
// ABSOLUTE doctor: read-only health report of an install. Opens the database read-only; writes only temp dirs.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { access, constants, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { absoluteHome } from '../lib/absolute-crypto.mjs';
import { validateConfig } from '../lib/absolute-config.mjs';
import { openStore } from '../lib/absolute-store.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const MCP_NAME = 'absolute-database';
const MCP_TOOLS = 9;
const MIN_CONTEXT = 100000;
const CLI_DIR = { claude: '.claude', codex: '.codex' };
const HOOKS_FILE = { claude: 'settings.json', codex: 'hooks.json' };
// [event, script] pairs the installer registers from hooks/hooks.json.
const EXPECTED_HOOKS = [
  ['PreCompact', 'absolute-compact'], ['PostCompact', 'absolute-compact'],
  ['SessionStart', 'absolute-resume'], ['SessionStart', 'absolute-initializing'], ['SessionStart', 'absolute-graph'],
  ['UserPromptSubmit', 'absolute-guard'], ['UserPromptSubmit', 'absolute-capture'], ['Stop', 'absolute-capture'],
];

const exists = (p) => access(p).then(() => true, () => false);
const ok = (name, detail = '') => ({ name, status: 'ok', detail });
const warn = (name, detail) => ({ name, status: 'warn', detail });
const fail = (name, detail) => ({ name, status: 'fail', detail });

export function parseArgs(argv) {
  const out = { cli: 'claude', home: homedir(), json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') out.json = true;
    else if (a === '--cli' || a === '--home') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`Falta el valor de ${a}.`);
      if (a === '--home') out.home = resolve(v);
      else if (CLI_DIR[v]) out.cli = v;
      else throw new Error(`--cli debe ser claude o codex (recibido: ${v}).`);
    } else throw new Error(`Argumento desconocido: ${a}. Uso: node setup/doctor.mjs [--cli claude|codex] [--home <dir>] [--json]`);
  }
  return out;
}

// Runs one probe; a thrown error becomes a FALLA line instead of aborting the report.
const guard = async (name, fn) => {
  try {
    return await fn();
  } catch (e) {
    return fail(name, e.message);
  }
};

async function checkNode() {
  const [maj, min] = process.versions.node.split('.').map(Number);
  if (maj < 22 || (maj === 22 && min < 5)) return fail('Node', `${process.versions.node}: se necesita 22.5 o superior.`);
  await import('node:sqlite');
  return ok('Node', `${process.versions.node}, node:sqlite disponible`);
}

async function checkDir(absoluteDir) {
  if (!(await exists(absoluteDir))) return warn('Carpeta de datos', `${absoluteDir} no existe todavía (se crea con la primera sesión)`);
  await access(absoluteDir, constants.W_OK);
  return ok('Carpeta de datos', `${absoluteDir} escribible`);
}

async function checkMemory(absoluteDir) {
  const keyPath = join(absoluteDir, 'key');
  const hasDb = await exists(join(absoluteDir, 'db.sqlite'));
  const hasKey = await exists(keyPath);
  if (!hasDb && !hasKey) return [warn('Memoria', 'sin memoria todavía (ni clave ni base de datos)')];
  const out = [];
  if (!hasKey) return [fail('Clave', `falta ${keyPath} y la base de datos existe: no se puede descifrar`)];
  const st = await stat(keyPath);
  const mode = st.mode & 0o777;
  if (mode & 0o077) out.push(fail('Clave', `permisos ${mode.toString(8)} en ${keyPath}: debe ser 600 (chmod 600)`));
  else if (st.size !== 32) out.push(fail('Clave', `tamaño ${st.size} bytes: se esperan 32`));
  else out.push(ok('Clave', 'presente, 32 bytes, permisos 600'));
  if (!hasDb) return [...out, warn('Base de datos', 'sin base de datos todavía')];
  const store = await openStore(absoluteDir, { readOnly: true });
  if (!store) return [...out, fail('Base de datos', 'no se pudo abrir')];
  try {
    const session = store.sessions({ limit: 50 }).find((s) => s.rows > 0);
    if (!session) return [...out, warn('Base de datos', 'abre bien, pero sin filas todavía')];
    const [row] = store.list(session.session_id, { limit: 1 }); // list decrypts: throws on a wrong or tampered key
    out.push(ok('Base de datos', `abre y descifra una fila de ${session.rows} (sesión ${session.session_id.slice(0, 8)})`));
    return row ? out : [...out, warn('Base de datos', 'fila no legible')];
  } finally {
    store.close();
  }
}

async function checkConfig(absoluteDir) {
  const file = join(absoluteDir, 'config.json');
  if (!(await exists(file))) return warn('config.json', `no existe (se usan los valores por defecto)`);
  return ok('config.json', JSON.stringify(validateConfig(JSON.parse(await readFile(file, 'utf8')))));
}

// Reverses the installer's shell escaping of the clone path.
const unescape = (s) => s.replace(/\\([\\"$`])/g, '$1');

async function checkSettings(cli, home) {
  const file = join(home, CLI_DIR[cli], HOOKS_FILE[cli]);
  if (!(await exists(file))) return { checks: [fail('Archivo de hooks', `falta ${file}: ejecuta node setup/install.mjs`)] };
  let json;
  try {
    json = JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    return { checks: [fail('Archivo de hooks', `${file} ilegible o JSON inválido (${e.message})`)] };
  }
  const checks = [ok('Archivo de hooks', file)];
  for (const [event, script] of EXPECTED_HOOKS) {
    const name = `Hook ${event} ${script}`;
    const cmds = (Array.isArray(json.hooks?.[event]) ? json.hooks[event] : []).flatMap((g) => (Array.isArray(g?.hooks) ? g.hooks : [])).map((h) => h?.command).filter((c) => typeof c === 'string');
    const mine = cmds.filter((c) => c.includes(`${script}.mjs`));
    if (!mine.length) {
      checks.push(fail(name, `no registrado en ${file}`));
      continue;
    }
    const paths = mine.map((c) => /node\s+"((?:[^"\\]|\\.)*)"/.exec(c)?.[1]).map((p) => (p ? unescape(p) : null));
    const missing = [];
    for (const [i, p] of paths.entries()) if (!p || !(await exists(p))) missing.push(p ?? mine[i]);
    checks.push(missing.length ? fail(name, `el script no existe: ${missing.join(', ')} (¿se movió o borró el clon?)`) : ok(name, paths[0]));
  }
  return { checks, env: json.env };
}

function checkEnv(env) {
  const raw = env?.CLAUDE_CODE_AUTO_COMPACT_WINDOW;
  if (raw === undefined) return warn('Límite de contexto', 'env CLAUDE_CODE_AUTO_COMPACT_WINDOW ausente: Claude Code usa su límite por defecto');
  const n = Number(raw);
  if (!Number.isInteger(n) || n < MIN_CONTEXT) return fail('Límite de contexto', `CLAUDE_CODE_AUTO_COMPACT_WINDOW=${raw}: debe ser un entero >= ${MIN_CONTEXT}`);
  return ok('Límite de contexto', `CLAUDE_CODE_AUTO_COMPACT_WINDOW=${n}`);
}

async function checkCopied(cli, home) {
  const out = [];
  for (const c of ['agents', 'rules', 'skills']) {
    const dir = join(home, CLI_DIR[cli], c);
    const files = (await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])).filter((e) => e.isFile()).length;
    out.push(files ? ok(`Archivos ${c}`, `${files} en ${dir}`) : warn(`Archivos ${c}`, `ninguno en ${dir}`));
  }
  return out;
}

// Binary missing or runner failing -> warn (nothing can be said); binary ran fine but the server is not listed or not connected -> fail.
function checkMcpList(cli, runCommand) {
  const name = 'MCP registrado';
  if (cli !== 'claude') return warn(name, 'Codex: el registro del MCP es manual y no se verifica');
  let r;
  try {
    r = runCommand('claude', ['mcp', 'list']);
  } catch (e) {
    return warn(name, `no se pudo ejecutar claude (${e.message})`);
  }
  if (!r || r.error || typeof r.status !== 'number') return warn(name, `binario claude no disponible (${r?.error?.message ?? 'sin respuesta'})`);
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
  if (r.status !== 0) return warn(name, `claude mcp list terminó con código ${r.status}`);
  const line = out.split('\n').find((l) => l.includes(MCP_NAME));
  if (!line) return fail(name, `${MCP_NAME} no aparece en claude mcp list: instala la categoría mcp`);
  const connected = /✓|\bconnected\b/i.test(line) && !/not connected|failed|✗|needs auth/i.test(line);
  return connected ? ok(name, line.trim()) : fail(name, `${MCP_NAME} registrado pero no conectado: ${line.trim()}`);
}

function handshake(root, absoluteDir, timeoutMs = 5000) {
  const name = 'MCP handshake';
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(root, 'mcp', 'absolute-database.mjs')], { env: { ...process.env, ABSOLUTE_HOME: absoluteDir }, stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = '';
    let settled = false;
    const end = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill('SIGKILL');
      done(res);
    };
    const timer = setTimeout(() => end(fail(name, `sin respuesta en ${timeoutMs / 1000} s`)), timeoutMs);
    child.on('error', (e) => end(fail(name, `no arrancó: ${e.message}`)));
    child.on('exit', () => end(fail(name, 'el servidor terminó antes de responder')));
    child.stdout.on('data', (c) => {
      buf += c;
      for (const line of buf.split('\n').slice(0, -1)) {
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.id === 2) {
          const n = msg.result?.tools?.length ?? 0;
          end(n === MCP_TOOLS ? ok(name, `initialize y tools/list: ${n} herramientas`) : fail(name, `se esperaban ${MCP_TOOLS} herramientas y hay ${n}`));
        }
      }
    });
    const send = (o) => child.stdin.write(`${JSON.stringify(o)}\n`);
    child.stdin.on('error', () => {});
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'absolute-doctor', version: '0' } } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  });
}

// Binds the panel on a free port inside a throw-away dir, probes /health and closes it.
async function checkPanel(root) {
  const name = 'Panel';
  const tmp = await mkdtemp(join(tmpdir(), 'absolute-doctor-'));
  let panel;
  try {
    const { createPanel } = await import(pathToFileURL(join(root, 'web', 'absolute-panel.mjs')).href);
    panel = await createPanel({ dir: tmp, cwd: tmp, token: randomBytes(8).toString('hex'), port: 0 });
    const { address, port } = panel.server.address();
    if (address !== '127.0.0.1') return fail(name, `escucha en ${address}: debe ser 127.0.0.1`);
    const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
    if (!(await r.json()).ok) return fail(name, '/health no respondió ok');
    return ok(name, `127.0.0.1:${port} responde y se cierra`);
  } finally {
    await panel?.close();
    await rm(tmp, { recursive: true, force: true });
  }
}

export async function doctor({ cli = 'claude', home = homedir(), absoluteDir = absoluteHome(), root = repo, runCommand } = {}) {
  if (!CLI_DIR[cli]) throw new Error(`CLI desconocido: ${cli}`);
  const run = runCommand ?? ((cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 30000, env: { ...process.env, HOME: home } }));
  const checks = [];
  const add = async (name, fn) => {
    const r = await guard(name, fn);
    checks.push(...[r].flat());
  };
  await add('Node', checkNode);
  await add('Carpeta de datos', () => checkDir(absoluteDir));
  await add('Memoria', () => checkMemory(absoluteDir));
  await add('config.json', () => checkConfig(absoluteDir));
  let settings = { checks: [] };
  await add('Archivo de hooks', async () => ((settings = await checkSettings(cli, home)), settings.checks));
  if (cli === 'claude') await add('Límite de contexto', () => checkEnv(settings.env));
  await add('Archivos copiados', () => checkCopied(cli, home));
  await add('MCP registrado', () => checkMcpList(cli, run));
  await add('MCP handshake', () => handshake(root, absoluteDir));
  await add('Panel', () => checkPanel(root));
  return { checks, ok: checks.every((c) => c.status !== 'fail') };
}

const LABEL = { ok: 'OK    ', warn: 'AVISO ', fail: 'FALLA ' };
export function formatReport({ checks, ok: allOk }) {
  const lines = checks.map((c) => `${LABEL[c.status]} ${c.name}${c.detail ? `: ${c.detail}` : ''}`);
  const n = (s) => checks.filter((c) => c.status === s).length;
  lines.push('', `${allOk ? 'Todo bien' : 'Hay fallas'}: ${n('ok')} OK, ${n('warn')} avisos, ${n('fail')} fallas.`);
  return lines.join('\n');
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  const report = await doctor(args);
  console.log(args.json ? JSON.stringify(report, null, 2) : formatReport(report));
  process.exit(report.ok ? 0 : 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
