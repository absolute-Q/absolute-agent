#!/usr/bin/env node
// SessionStart (startup|clear): injects a compressed ABSOLUTE/1 map of the repository.
import { open as openFile, readFile, readdir, stat } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../lib/absolute-store.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const MAX_CHARS = 9000; // SessionStart additionalContext is capped at 10000 per string
const MAX_DEPTH = 4;
const MAX_ENTRIES = 20_000;
const MAX_PEEK_BYTES = 1024 * 1024;
const MAX_DESCRIPTIONS = 40;
const MAX_DESC_PER_DIR = 6;
const MAX_LISTED_NAMES = 8;
const IGNORED = new Set(['.git', 'node_modules', 'target', 'dist', 'build', '.venv', '__pycache__', '.next', '.atl', 'coverage']);
const TEXT_EXT = new Set(['.md', '.mjs', '.js', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.rs', '.go', '.java', '.kt', '.sh', '.rb', '.php', '.c', '.h', '.cpp', '.sql']);
const STACKS = [['package.json', 'node'], ['Cargo.toml', 'rust'], ['go.mod', 'go'], ['pyproject.toml', 'python'], ['pom.xml', 'java']];

// Fallback when no manifest names the stack: the dominant source extension decides (.md alone means documentation).
const EXT_STACK = { '.mjs': 'Node ESM', '.js': 'Node ESM', '.cjs': 'Node CJS', '.ts': 'TypeScript', '.tsx': 'TypeScript', '.jsx': 'Node ESM', '.py': 'Python', '.go': 'Go', '.rs': 'Rust', '.java': 'Java', '.kt': 'Kotlin', '.rb': 'Ruby', '.php': 'PHP', '.c': 'C', '.h': 'C', '.cpp': 'C++', '.sh': 'Shell', '.sql': 'SQL' };

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isIgnored = (name) => IGNORED.has(name) || (name.startsWith('.') && name !== '.github');
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

async function readText(path, max = MAX_PEEK_BYTES) {
  try {
    if ((await stat(path)).size > max) return null;
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

// Depth-first walk in sorted order: deterministic for the same tree. Symlinks are never followed.
async function scan(root) {
  const dirs = []; // {rel, depth, files, subdirs}
  const seen = { entries: 0, ignored: new Set(), deep: 0, symlinks: 0, limit: false };
  async function walk(abs, rel, depth) {
    const node = { rel, depth, files: [], subdirs: [] };
    dirs.push(node);
    let entries = [];
    try {
      entries = await readdir(abs, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => cmp(a.name, b.name));
    for (const e of entries) {
      if (seen.entries >= MAX_ENTRIES) {
        seen.limit = true;
        break;
      }
      seen.entries++;
      if (e.isSymbolicLink()) seen.symlinks++;
      else if (e.isDirectory()) {
        if (isIgnored(e.name)) seen.ignored.add(e.name);
        else if (depth >= MAX_DEPTH) seen.deep++;
        else node.subdirs.push(e.name);
      } else if (e.isFile()) node.files.push(e.name);
    }
    for (const name of node.subdirs) {
      if (seen.limit) break;
      await walk(join(abs, name), rel ? `${rel}/${name}` : name, depth + 1);
    }
  }
  await walk(root, '', 0);
  return { dirs, seen };
}

// Markdown: frontmatter description (100 chars), else first heading. Other text files: first comment line. null for binary, big or uncommented files.
function describe(text, ext) {
  if (text.slice(0, 1024).includes('\0')) return null;
  const lines = text.split('\n', 40);
  if (ext === '.md') {
    let body = lines;
    if (lines[0]?.trim() === '---') {
      const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
      if (end > 0) {
        const fm = lines.slice(1, end);
        body = lines.slice(end + 1);
        const at = fm.findIndex((l) => /^description:/.test(l));
        if (at >= 0) {
          let v = fm[at].slice('description:'.length).trim();
          if (/^[>|][+-]?$/.test(v)) {
            const cont = [];
            for (const l of fm.slice(at + 1)) {
              if (!/^\s/.test(l)) break;
              cont.push(l.trim());
            }
            v = cont.join(' ');
          }
          v = v.replace(/^(["'])(.*)\1$/, '$2').trim();
          if (v) return v.slice(0, 100);
        }
      }
    }
    for (const l of body) {
      const m = /^#{1,6}\s+(.+)/.exec(l);
      if (m) return clip(m[1].trim(), 80);
    }
    return null;
  }
  for (const l of lines.slice(0, 12)) {
    if (l.startsWith('#!')) continue;
    const m = /^\s*(?:\/\/+|#|--|\/\*+!?|\*)\s*(.+?)\s*(?:\*\/)?\s*$/.exec(l);
    if (m && m[1]) return clip(m[1], 80);
  }
  return null;
}

async function describeFiles(root, dirs) {
  const cands = [];
  for (const d of dirs) {
    let n = 0;
    for (const f of d.files) {
      const ext = extname(f).toLowerCase();
      if (!TEXT_EXT.has(ext) || n >= MAX_DESC_PER_DIR) continue;
      cands.push({ dir: d, name: f, ext });
      n++;
    }
  }
  cands.sort((a, b) => a.dir.depth - b.dir.depth || cmp(a.dir.rel, b.dir.rel) || cmp(a.name, b.name));
  let skipped = 0;
  for (const c of cands.slice(0, MAX_DESCRIPTIONS)) {
    let text = null;
    try {
      const path = join(root, c.dir.rel, c.name);
      if ((await stat(path)).size <= MAX_PEEK_BYTES) {
        const fh = await openFile(path, 'r');
        try {
          const buf = Buffer.alloc(4096);
          const { bytesRead } = await fh.read(buf, 0, 4096, 0);
          text = buf.subarray(0, bytesRead).toString('utf8');
        } finally {
          await fh.close();
        }
      }
    } catch {
      text = null;
    }
    const desc = text === null ? null : describe(text, c.ext);
    if (desc) (c.dir.desc ??= []).push([c.name, desc]);
    else skipped++;
  }
  return skipped + Math.max(0, cands.length - MAX_DESCRIPTIONS);
}

function inferStack(dirs) {
  const counts = new Map();
  for (const [ext, n] of extHistogram(dirs)) if (EXT_STACK[ext]) counts.set(EXT_STACK[ext], (counts.get(EXT_STACK[ext]) ?? 0) + n);
  const top = [...counts].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0]?.[0];
  if (top) return [`inferido: ${top}`];
  return extHistogram(dirs).some(([ext]) => ext === '.md') ? ['inferido: documentación'] : [];
}

async function project(root, dirs) {
  const rootFiles = dirs[0].files;
  const stacks = STACKS.filter(([f]) => rootFiles.includes(f)).map(([, s]) => s);
  if (!stacks.length) stacks.push(...inferStack(dirs));
  let name = basename(root);
  const cmds = [];
  const entries = [];
  if (rootFiles.includes('package.json')) {
    try {
      const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
      if (typeof pkg.name === 'string' && pkg.name) name = pkg.name;
      if (typeof pkg.main === 'string') entries.push(`main=${pkg.main}`);
      if (typeof pkg.bin === 'string') entries.push(`bin=${pkg.bin}`);
      else if (pkg.bin && typeof pkg.bin === 'object') entries.push(`bin=${Object.values(pkg.bin).join(',')}`);
      for (const [k, v] of Object.entries(pkg.scripts ?? {}).slice(0, 15)) cmds.push(`npm run ${k}: ${clip(String(v), 60)}`);
    } catch {
      // unreadable package.json: keep the directory name, list no scripts
    }
  }
  if (rootFiles.includes('Makefile')) {
    const text = await readText(join(root, 'Makefile'));
    const targets = new Set();
    for (const m of (text ?? '').matchAll(/^([A-Za-z0-9][\w.-]*)[ \t]*:(?!=)/gm)) targets.add(m[1]);
    for (const t of [...targets].slice(0, 15)) cmds.push(`make ${t}`);
  }
  for (const f of rootFiles.filter((x) => /^readme/i.test(x))) entries.push(f);
  return { name, stacks, cmds, entries };
}

function extHistogram(dirs) {
  const counts = new Map();
  for (const d of dirs) {
    for (const f of d.files) {
      const ext = extname(f).toLowerCase() || '(sin ext)';
      counts.set(ext, (counts.get(ext) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]));
}

function dirLine(d) {
  const label = d.rel ? `${d.rel}/` : './';
  const n = d.files.length;
  let names = '';
  if (n > 0) {
    names = n <= MAX_LISTED_NAMES ? d.files.join(', ') : extHistogram([d]).slice(0, 5).map(([e, c]) => `${e} ${c}`).join(', ');
  }
  return { label, n, names };
}

function subtree(d, dirs) {
  const prefix = d.rel ? `${d.rel}/` : '';
  const sub = dirs.filter((x) => x !== d && (d.rel === '' || x.rel.startsWith(prefix)));
  return { dirs: sub.length, files: sub.reduce((s, x) => s + x.files.length, 0) };
}

function render({ proj, dirs, seen, skippedDesc }, level) {
  const total = { dirs: dirs.length - 1, files: dirs.reduce((s, d) => s + d.files.length, 0) };
  const hist = extHistogram(dirs).slice(0, 5).map(([e, c]) => `${e} ${c}`).join(', ') || '-';
  const arch = [];
  if (proj.entries.length) arch.push(`- entradas: ${proj.entries.join(', ')}`);
  for (const d of dirs.filter((x) => x.depth <= level)) {
    const { label, n, names } = dirLine(d);
    if (n === 0 && d.depth > 0 && d.subdirs.length > 0 && d.depth < level) continue; // pure container, children show the structure
    let line = `- ${label} (${n} archivos)${names ? `: ${names}` : ''}`;
    if (d.depth === level && d.subdirs.length) {
      const s = subtree(d, dirs);
      line += ` [+${s.dirs} subdirs, ${s.files} archivos más profundos]`;
    }
    arch.push(line);
    for (const [f, desc] of d.desc ?? []) arch.push(`  ${f}: ${desc}`);
  }
  const risk = [];
  if (seen.ignored.size) risk.push(`ignorados: ${[...seen.ignored].sort(cmp).slice(0, 10).join(', ')}`);
  if (seen.deep) risk.push(`profundidad > ${MAX_DEPTH} no explorada (${seen.deep} dirs)`);
  if (seen.limit) risk.push(`límite de ${MAX_ENTRIES} entradas alcanzado: mapa parcial`);
  if (seen.symlinks) risk.push(`symlinks omitidos: ${seen.symlinks}`);
  if (skippedDesc) risk.push(`sin descripción: ${skippedDesc} archivos (binarios, > 1 MB, sin comentario o fuera del tope de ${MAX_DESCRIPTIONS})`);
  if (level < MAX_DEPTH) risk.push(`ARCH recortado a profundidad ${level} por límite de ${MAX_CHARS} caracteres`);
  return [
    'ABSOLUTE/1',
    `OBJ: ${proj.name} (${proj.stacks.join(', ') || 'stack no detectado'})`,
    `EST: ${total.dirs} dirs, ${total.files} archivos; ext: ${hist}`,
    'HECHO:',
    '-',
    'PEND:',
    '-',
    'ARCH:',
    ...arch,
    'CMD:',
    ...(proj.cmds.length ? proj.cmds.map((c) => `- ${c}`) : ['-']),
    'RIESGO:',
    ...(risk.length ? risk.map((r) => `- ${r}`) : ['-']),
  ];
}

export async function buildMap(root, budget) {
  const { dirs, seen } = await scan(root);
  const proj = await project(root, dirs);
  const skippedDesc = await describeFiles(root, dirs);
  const ctx = { proj, dirs, seen, skippedDesc };
  let lines = [];
  for (let level = MAX_DEPTH; level >= 0; level--) {
    lines = render(ctx, level);
    if (lines.join('\n').length <= budget) return lines.join('\n');
  }
  // Last resort: drop trailing ARCH lines (RIESGO says so) until it fits.
  const at = lines.indexOf('CMD:');
  const archStart = lines.indexOf('ARCH:') + 1;
  const note = '- ARCH truncado por límite de caracteres';
  const head = lines.slice(0, at);
  const tail = lines.slice(at);
  tail.push(note);
  while (head.length > archStart && [...head, ...tail].join('\n').length > budget) head.pop();
  return [...head, ...tail].join('\n').slice(0, budget);
}

// Returns the text to print on stdout ('' when the source is not a new session).
export async function handle(input, dir) {
  if (input.source !== 'startup' && input.source !== 'clear') return '';
  const cwd = input.cwd ?? process.cwd();
  const head = (await readFile(join(here, 'absolute-graph.md'), 'utf8').catch(() => '')).trim();
  const budget = MAX_CHARS - (head ? head.length + 2 : 0);
  const map = await buildMap(cwd, budget);
  // Best effort: a store failure must never block the map.
  if (input.session_id) {
    try {
      const store = await (dir ? openStore(dir) : openStore());
      try {
        store.add(input.session_id, { content: map, kind: 'map', role: 'assistant', cwd });
      } finally {
        store.close();
      }
    } catch (e) {
      console.error(`absolute-graph: no se guardó el mapa (${e.message})`);
    }
  }
  const additionalContext = head ? `${head}\n\n${map}` : map;
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } });
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  process.stdout.write(await handle(JSON.parse(raw)));
}

// Exit 1 is a non-blocking error: the session starts and the user sees stderr.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((e) => {
    console.error(`absolute-graph: ${e.message}`);
    process.exit(1);
  });
}
