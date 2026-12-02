#!/usr/bin/env node
import { access, cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emitKeypressEvents } from 'node:readline';
import { spawnSync } from 'node:child_process';
import { absoluteHome } from '../lib/absolute-crypto.mjs';
import { readConfig, writeConfig, validateConfig } from '../lib/absolute-config.mjs';
import { LOGO } from './logo.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');

export const TARGETS = { 'Claude Code': '.claude', Codex: '.codex' };
export const CATEGORIES = ['agents', 'rules', 'skills', 'hooks', 'mcp'];
// Only the .md configs are copied to <cfg>/<category>. hooks and mcp run from the clone.
export const COPIED = ['agents', 'rules', 'skills'];
export const CONTEXT_LIMITS = [150000, 100000, 200000, 300000];
export const REMINDER_MINUTES = [30, 15, 60];
export const MCP_NAME = 'absolute-database';
// File that declares hooks for each CLI (top-level `hooks` key).
export const HOOKS_FILE = { 'Claude Code': 'settings.json', Codex: 'hooks.json' };

export function planInstall(target, categories, home = homedir(), source = repo) {
  return categories.filter((c) => COPIED.includes(c)).map((c) => ({ from: join(source, c), to: join(home, TARGETS[target], c) }));
}

// A handler is ABSOLUTE's when its command runs <dir>/hooks/<name>.mjs (any quoting, any clone path) and <name> is a hook
// ABSOLUTE ships: a basename in the manifest being installed, or one it shipped in earlier versions.
// A foreign hooks/absolute-lint.mjs is not ours.
const HOOK_SCRIPT = /[\\/]hooks[\\/](absolute-[\w.-]+)\.mjs/;
const HISTORICAL = ['absolute-compact', 'absolute-resume', 'absolute-initializing', 'absolute-graph', 'absolute-capture'];
const hookName = (h) => (typeof h?.command === 'string' ? HOOK_SCRIPT.exec(h.command)?.[1] : undefined);

// Replaces ABSOLUTE's handlers with the incoming ones: strips the old ones from every event
// (dropping groups and events it empties), leaves foreign handlers in place and in order,
// then appends incoming groups, skipping exact duplicates.
export function mergeHooks(existing = {}, incoming = {}) {
  const names = new Set(HISTORICAL);
  for (const g of Object.values(incoming).flat()) for (const h of g?.hooks ?? []) if (hookName(h)) names.add(hookName(h));
  const owned = (h) => names.has(hookName(h));
  const out = {};
  for (const [event, groups] of Object.entries(existing)) {
    const kept = groups.flatMap((g) => {
      if (!Array.isArray(g?.hooks) || !g.hooks.some(owned)) return [g];
      const hooks = g.hooks.filter((h) => !owned(h));
      return hooks.length ? [{ ...g, hooks }] : [];
    });
    if (kept.length || !groups.length) out[event] = kept;
  }
  for (const [event, groups] of Object.entries(incoming)) {
    const have = out[event] ?? [];
    const fresh = groups.filter((g) => !have.some((h) => JSON.stringify(h) === JSON.stringify(g)));
    out[event] = [...have, ...fresh];
  }
  return out;
}

const exists = (p) => access(p).then(() => true, () => false);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const validHooks = (h) => h === undefined || (isObj(h) && Object.values(h).every(Array.isArray));

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw new Error(`${path}: JSON ilegible o inválido (${e.message}). No se tocó nada.`);
  }
}

export const mcpArgs = (root) => ['mcp', 'add', '--scope', 'user', MCP_NAME, '--', 'node', join(root, 'mcp', 'absolute-database.mjs')];
// `claude mcp add` edits $HOME/.claude.json: always point HOME at the install home.
const runIn = (home, spawn) => (cmd, args) => spawn(cmd, args, { encoding: 'utf8', env: { ...process.env, HOME: home } });

// Copies a tree into the backup. Only a missing top-level path is ignored; inside the tree
// dangling symlinks are skipped and every other error aborts before anything is deleted.
async function backupPath(from, to) {
  if (!(await exists(from))) return;
  const live = (src) => stat(src).then(() => true, (e) => {
    if (e.code === 'ENOENT' || e.code === 'ELOOP') return false;
    throw e;
  });
  await cp(from, to, { recursive: true, dereference: true, filter: live });
}

// Escapes a path for a double-quoted shell string, then for the JSON string that holds it.
const shellRoot = (root) => JSON.stringify(root.replace(/[\\"$`]/g, '\\$&')).slice(1, -1);

// What an install would do, as Spanish lines (used by --dry-run).
export function describeInstall({ target, categories, wipe = false, contextLimit, reminderMinutes, home = homedir(), source = repo, absoluteDir = absoluteHome() }) {
  const cfg = join(home, TARGETS[target]);
  const lines = planInstall(target, categories, home, source).map((p) => `Copiar ${p.from} -> ${p.to}`);
  const claude = target === 'Claude Code';
  if (categories.includes('hooks')) lines.push(`Registrar hooks de ${join(source, 'hooks', 'hooks.json')} en ${join(cfg, HOOKS_FILE[target])} (se ejecutan desde ${source}).`);
  if (categories.includes('mcp')) {
    lines.push(claude ? `Registrar el servidor MCP ${MCP_NAME}: claude ${mcpArgs(source).join(' ')}` : `Codex: el servidor MCP ${MCP_NAME} se registra a mano (no automático).`);
  }
  if (claude && contextLimit) lines.push(`Configurar ${join(cfg, 'settings.json')} env CLAUDE_CODE_AUTO_COMPACT_WINDOW=${contextLimit}`);
  if (claude && reminderMinutes) lines.push(`Configurar ${join(cfg, 'settings.json')} env ABSOLUTE_REMINDER_MINUTES=${reminderMinutes}`);
  if (contextLimit || reminderMinutes) lines.push(`Escribir ${join(absoluteDir, 'config.json')}: ${JSON.stringify({ contextLimit, reminderMinutes })}`);
  if (wipe) lines.push(`Se eliminará el contenido actual de: ${categories.filter((c) => COPIED.includes(c)).join(', ') || '(nada)'}${categories.includes('hooks') ? ` y los hooks de ${HOOKS_FILE[target]}` : ''}.`);
  if (wipe && claude) {
    lines.push(`Limpieza total: se desactivan los plugins de ${join(cfg, 'settings.json')} (enabledPlugins) y se quitan los servidores MCP de usuario de ${join(home, '.claude.json')} salvo ${MCP_NAME} (claude mcp remove --scope user).`);
    lines.push(`Copia de seguridad previa de ${join(cfg, 'settings.json')} y ${join(home, '.claude.json')}.`);
  }
  return lines;
}

// Order matters: validate everything first (fail before touching anything), back up, then change.
// `wipe` deletes the existing content of the copied categories (and the CLI's hooks entries);
// the backup is always taken first. Returns the backup directory.
export async function install({
  target, categories, wipe = false, home = homedir(), source = repo, now = new Date(),
  contextLimit, reminderMinutes, spawn = spawnSync, runCommand = runIn(home, spawn), absoluteDir = absoluteHome(), log = console.log,
}) {
  const stop = (msg) => new Error(`${msg} No se tocó nada.`);
  if (!categories.every((c) => CATEGORIES.includes(c))) throw stop('Categoría desconocida.');
  for (const c of categories) if (!(await exists(join(source, c)))) throw stop(`Falta ${join(source, c)} en el repositorio.`);
  const root = resolve(source);

  const claude = target === 'Claude Code';
  const cfg = join(home, TARGETS[target]);
  const hooksPath = join(cfg, HOOKS_FILE[target]);
  const withHooks = categories.includes('hooks');
  const withMcp = categories.includes('mcp');
  const env = {};
  if (claude && contextLimit !== undefined) env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = String(contextLimit);
  if (claude && reminderMinutes !== undefined) env.ABSOLUTE_REMINDER_MINUTES = String(reminderMinutes);
  const withEnv = Object.keys(env).length > 0;
  const withConfig = contextLimit !== undefined || reminderMinutes !== undefined;
  let config = null;
  if (withConfig) {
    try {
      config = validateConfig({ ...readConfig(absoluteDir), ...(contextLimit !== undefined && { contextLimit }), ...(reminderMinutes !== undefined && { reminderMinutes }) });
    } catch (e) {
      throw stop(e.message);
    }
  }

  // Clean install (wipe on Claude Code): also disable plugins and drop foreign user-scope MCP servers.
  const clean = wipe && claude;
  const claudeJsonPath = join(home, '.claude.json');
  const claudeJson = clean ? ((await readJson(claudeJsonPath)) ?? {}) : null;
  if (clean && !(isObj(claudeJson) && (claudeJson.mcpServers === undefined || isObj(claudeJson.mcpServers)))) throw stop(`Estructura inválida en ${claudeJsonPath}.`);
  const foreignMcp = clean ? Object.keys(claudeJson.mcpServers ?? {}).filter((n) => n !== MCP_NAME) : [];

  const touchSettings = withHooks || withEnv || clean;
  const settings = touchSettings ? ((await readJson(hooksPath)) ?? {}) : null;
  const manifest = withHooks ? await readJson(join(source, 'hooks', 'hooks.json')) : null;
  if (touchSettings && !(isObj(settings) && validHooks(settings.hooks) && (settings.env === undefined || isObj(settings.env)) && (!clean || settings.enabledPlugins === undefined || isObj(settings.enabledPlugins)))) {
    throw stop(`Estructura inválida en ${hooksPath}.`);
  }
  if (withHooks && manifest && !(isObj(manifest) && validHooks(manifest.hooks))) throw stop('Estructura de hooks inválida en el hooks.json del repositorio.');
  const incoming = JSON.parse(JSON.stringify(manifest?.hooks ?? {}).replaceAll('{{ROOT}}', () => shellRoot(root)));
  const left = JSON.stringify(incoming).match(/\{\{[A-Za-z_]+\}\}/);
  if (left) throw stop(`El hooks.json del repositorio trae el marcador sin resolver ${left[0]}.`);

  const stamp = `absolute-backup-${now.toISOString().replace(/[:.]/g, '-')}`;
  let backup = join(cfg, stamp);
  for (let n = 1; await exists(backup); n++) backup = join(cfg, `${stamp}-${n}`);
  const toBackup = [...categories.filter((c) => COPIED.includes(c)).map((c) => join(cfg, c)), ...(touchSettings ? [hooksPath] : [])];
  for (const p of toBackup) {
    await backupPath(p, join(backup, relative(cfg, p)));
  }
  // `claude mcp add` edits ~/.claude.json outside the config dir.
  if ((withMcp || clean) && claude) await cp(claudeJsonPath, join(backup, '.claude.json')).catch((e) => { if (e.code !== 'ENOENT') throw e; });

  for (const c of categories.filter((x) => COPIED.includes(x))) {
    const to = join(cfg, c);
    if (wipe) await rm(to, { recursive: true, force: true });
    await mkdir(to, { recursive: true });
    await cp(join(source, c), to, { recursive: true, force: false, errorOnExist: false });
  }

  if (touchSettings) {
    const next = { ...settings };
    if (withHooks) next.hooks = mergeHooks(wipe ? {} : settings.hooks, incoming);
    if (withEnv) next.env = { ...settings.env, ...env };
    if (clean && settings.enabledPlugins !== undefined) next.enabledPlugins = {};
    await mkdir(cfg, { recursive: true });
    await writeFile(hooksPath, JSON.stringify(next, null, 2) + '\n');
  }
  if (config) writeConfig(absoluteDir, config);

  for (const name of foreignMcp) {
    const r = runCommand('claude', ['mcp', 'remove', '--scope', 'user', name]);
    if (r?.status === 0) log(`MCP ${name} eliminado.`);
    else log(`No se pudo eliminar el MCP ${name} (${r?.error?.message ?? (`${r?.stdout ?? ''}${r?.stderr ?? ''}`.trim() || `código ${r?.status}`)}). Hazlo a mano: claude mcp remove --scope user ${name}`);
  }

  if (withMcp) {
    if (!claude) {
      log(`Codex: registra a mano el servidor MCP ${MCP_NAME} (comando: node ${join(root, 'mcp', 'absolute-database.mjs')}). No se hizo automático.`);
    } else {
      const r = runCommand('claude', mcpArgs(root));
      const out = `${r?.stdout ?? ''}${r?.stderr ?? ''}`;
      if (r?.status === 0) log(`MCP ${MCP_NAME} registrado. Compruébalo con: claude mcp list`);
      else if (r?.status && /already exists/i.test(out)) log(`MCP ${MCP_NAME} ya estaba registrado.`);
      else log(`No se pudo registrar el MCP ${MCP_NAME} (${r?.error?.message ?? (out.trim() || `código ${r?.status}`)}). Hazlo a mano: claude ${mcpArgs(root).join(' ')}`);
    }
  }
  return backup;
}

function pick(title, items, multi = false) {
  return new Promise((resolve) => {
    const on = new Set();
    let i = 0;
    let drawn = 0;
    const draw = () => {
      if (drawn) process.stdout.write(`\x1b[${drawn}A\x1b[J`);
      const hint = multi ? ' (espacio marca, Enter confirma)' : '';
      const rows = items.map((x, n) => `${n === i ? '>' : ' '} ${multi ? (on.has(x) ? '[x] ' : '[ ] ') : ''}${x}`);
      process.stdout.write([title + hint, ...rows].join('\n') + '\n');
      drawn = rows.length + 1;
    };
    const done = (value) => {
      process.stdin.off('keypress', onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      resolve(value);
    };
    const onKey = (_, key = {}) => {
      if (key.ctrl && key.name === 'c') {
        done();
        process.exit(130);
      }
      if (key.name === 'up') i = (i - 1 + items.length) % items.length;
      else if (key.name === 'down') i = (i + 1) % items.length;
      else if (key.name === 'space' && multi) on.has(items[i]) ? on.delete(items[i]) : on.add(items[i]);
      else if (key.name === 'return' && (!multi || on.size)) return done(multi ? items.filter((x) => on.has(x)) : items[i]);
      draw();
    };
    emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKey);
    draw();
  });
}

async function main() {
  if (!process.stdin.isTTY) {
    console.error('El instalador necesita una terminal interactiva.');
    process.exit(1);
  }
  console.log(`\n${LOGO}\n`);
  const dryRun = process.argv.includes('--dry-run');
  const target = await pick('¿Dónde instalar?', Object.keys(TARGETS));
  const categories = await pick('¿Qué instalar?', CATEGORIES, true);
  const ask = async (title, values) => Number((await pick(title, values.map(String))));
  const contextLimit = target === 'Claude Code' ? await ask('Límite de contexto para compactar (tokens)', CONTEXT_LIMITS) : undefined;
  const reminderMinutes = categories.includes('hooks') || categories.includes('mcp') ? await ask('Minutos entre recordatorios', REMINDER_MINUTES) : undefined;
  const wipe = (await pick(
    '¿Eliminar la configuración externa existente (categorías elegidas y, en Claude Code, plugins y servidores MCP ajenos)? Se hace una copia de seguridad antes.',
    ['No, conservarla', 'Sí, eliminarla'],
  )).startsWith('Sí');
  console.log(describeInstall({ target, categories, wipe, contextLimit, reminderMinutes }).join('\n'));
  if (wipe && categories.includes('hooks') && !(await exists(join(repo, 'hooks', 'hooks.json')))) {
    console.log('Aviso: el repositorio no trae hooks/hooks.json. Se eliminarán los hooks externos y no se registrará ninguno.');
  }
  if ((await pick(dryRun ? 'Simulación (--dry-run)' : 'Confirmar', ['Instalar', 'Cancelar'])) === 'Cancelar') return;
  if (dryRun) return console.log('Simulación: no se copió, registró ni eliminó nada.');
  const backup = await install({ target, categories, wipe, contextLimit, reminderMinutes });
  console.log(`Instalado. Copia de seguridad en ${backup}`);
  if (!wipe) console.log('Los archivos existentes no se sobrescriben.');
  if (categories.includes('hooks') || categories.includes('mcp')) console.log(`Los hooks y el MCP se ejecutan desde ${repo}: no muevas ni borres este repositorio.`);
  if (target === 'Codex' && categories.includes('hooks')) console.log('Codex: revisa y marca como confiables los hooks nuevos antes de usarlos.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
