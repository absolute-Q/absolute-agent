// ABSOLUTE MCP server "absolute-database": stdio, newline-delimited JSON-RPC 2.0, no SDK.
// Lets the agent query/write its encrypted memory database (lib/absolute-store.mjs).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { absoluteHome } from '../lib/absolute-crypto.mjs';
import { KINDS, openStore } from '../lib/absolute-store.mjs';
import { FLOWS, STATUSES, addTask, listTasks, updateTask } from '../lib/absolute-tasks.mjs';

const SERVER = { name: 'absolute-database', version: '0.1.0' };
const DEFAULT_PROTOCOL = '2025-06-18';
const SAVE_KINDS = ['message', 'summary', 'map'];
const MAX_LIMIT = 50;
const MAX_TASK_LIMIT = 200;
const MAX_CHARS = 500;
const MAX_FIELD = 20_000; // cap for stored text fields
const MAX_LINE = 1_000_000; // cap for one stdin line
const MAX_NOTE = 200;
const MARKER = '[…truncado]';
const NO_MEMORY = 'sin memoria';

const prop = (type, description, extra = {}) => ({ type, description, ...extra });
const session = prop('string', 'Id de sesión (por defecto, la última del proyecto).');
const limit = prop('integer', 'Máximo de resultados (por defecto 10, tope 50).', { minimum: 1, maximum: MAX_LIMIT });
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

export const TOOLS = [
  {
    name: 'memory_save',
    description: 'Guarda contenido en la memoria cifrada de la sesión.',
    inputSchema: schema({ content: prop('string', 'Texto a guardar.'), kind: prop('string', 'Tipo de registro.', { enum: SAVE_KINDS }), session }, ['content']),
  },
  {
    name: 'memory_search',
    description: 'Busca texto en la memoria (sesiones del proyecto, o una sesión dada).',
    inputSchema: schema({ query: prop('string', 'Texto a buscar, sin distinguir mayúsculas.'), limit, session }, ['query']),
  },
  {
    name: 'memory_recent',
    description: 'Lista los registros más recientes de una sesión.',
    inputSchema: schema({ limit, kind: prop('string', 'Filtra por tipo.', { enum: KINDS }), session }),
  },
  {
    name: 'memory_sessions',
    description: 'Lista las sesiones del proyecto, la más reciente primero.',
    inputSchema: schema({ limit }),
  },
  {
    name: 'reminder_add',
    description: 'Añade un recordatorio a la memoria.',
    inputSchema: schema({ content: prop('string', 'Texto del recordatorio.') }, ['content']),
  },
  {
    name: 'reminder_list',
    description: 'Lista los recordatorios más recientes del proyecto.',
    inputSchema: schema({ limit }),
  },
  {
    name: 'task_add',
    description: 'Añade una tarea pendiente a la lista de tareas del proyecto.',
    inputSchema: schema({
      title: prop('string', 'Título de la tarea.'),
      flow: prop('string', 'Flujo (por defecto feat).', { enum: FLOWS }),
      agent: prop('string', 'Agente responsable.'),
      depends: prop('array', 'Ids de tareas de las que depende.', { items: { type: 'string' } }),
      done_when: prop('string', 'Criterio de hecho.'),
    }, ['title']),
  },
  {
    name: 'task_update',
    description: 'Cambia el estado de una tarea (y opcionalmente su nota).',
    inputSchema: schema({ id: prop('string', 'Id de la tarea, p. ej. T3.'), status: prop('string', 'Nuevo estado.', { enum: STATUSES }), note: prop('string', 'Nota breve.') }, ['id', 'status']),
  },
  {
    name: 'task_list',
    description: 'Lista las tareas del proyecto: sin filtro, todas las abiertas y las 10 hechas más recientes; con status, las más recientes de ese estado.',
    inputSchema: schema({ status: prop('string', 'Filtra por estado.', { enum: STATUSES }), limit: prop('integer', 'Máximo de resultados (por defecto 100, tope 200).', { minimum: 1, maximum: MAX_TASK_LIMIT }) }),
  },
];

const project = (ctx) => ctx.project ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

const cap = (s) => (s.length > MAX_FIELD ? s.slice(0, MAX_FIELD - MARKER.length) + MARKER : s);

function str(args, key, { required = false, capped = false } = {}) {
  const v = args[key];
  if (v === undefined || v === null) {
    if (required) throw new Error(`falta el argumento "${key}"`);
    return undefined;
  }
  if (typeof v !== 'string' || (required && !v.trim())) throw new Error(`"${key}" debe ser un texto${required ? ' no vacío' : ''}`);
  return capped ? cap(v) : v;
}

function lim(args) {
  if (args.limit === undefined) return 10;
  if (!Number.isInteger(args.limit) || args.limit < 1) throw new Error('"limit" debe ser un entero positivo');
  return Math.min(args.limit, MAX_LIMIT);
}

const line = (r) => `${new Date(r.ts).toISOString()} ${r.kind} ${r.role}: ${String(r.content).replace(/\s+/g, ' ').slice(0, MAX_CHARS)}`;
const lines = (rows) => (rows.length ? rows.map(line).join('\n') : NO_MEMORY);

// Each handler gets (store, args, cwd). Writes open with create:true, reads with create:false.
const WRITE = new Set(['memory_save', 'reminder_add', 'task_add', 'task_update']);

const taskLine = (t) =>
  `${t.id} [${t.status}] [${t.flow}] [${t.agent || '-'}] ${t.title} | depende: ${t.depends?.length ? t.depends.join(',') : '-'} | ${String(t.note || '-').replace(/\s+/g, ' ').slice(0, MAX_NOTE)}`;

const HANDLERS = {
  memory_save(store, args, cwd) {
    const kind = str(args, 'kind') ?? 'message';
    if (!SAVE_KINDS.includes(kind)) throw new Error(`kind inválido: ${kind}`);
    return save(store, args, cwd, str(args, 'content', { required: true, capped: true }), kind);
  },
  reminder_add: (store, args, cwd) => save(store, args, cwd, str(args, 'content', { required: true, capped: true }), 'reminder'),
  task_add: (store, args, cwd) =>
    taskLine(
      addTask(store, {
        cwd,
        title: str(args, 'title', { required: true, capped: true }),
        flow: str(args, 'flow'),
        agent: str(args, 'agent', { capped: true }),
        depends: args.depends,
        doneWhen: str(args, 'done_when', { capped: true }),
      }),
    ),
  task_update: (store, args, cwd) =>
    taskLine(updateTask(store, { cwd, id: str(args, 'id', { required: true }), status: str(args, 'status', { required: true }), note: str(args, 'note', { capped: true }) })),
  task_list(store, args, cwd) {
    const status = str(args, 'status');
    if (status && !STATUSES.includes(status)) throw new Error(`status inválido: ${status}`);
    let n = 100;
    if (args.limit !== undefined) {
      if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > MAX_TASK_LIMIT) throw new Error(`"limit" debe ser un entero entre 1 y ${MAX_TASK_LIMIT}`);
      n = args.limit;
    }
    const all = listTasks(store, { cwd, status });
    let tasks;
    if (status) tasks = all.slice(-n);
    else {
      const recentDone = all.filter((t) => t.status === 'hecha').sort((a, b) => b.ts - a.ts || b.id.slice(1) - a.id.slice(1)).slice(0, 10);
      const keep = new Set(recentDone);
      tasks = all.filter((t) => t.status !== 'hecha' || keep.has(t)).sort((a, b) => (a.status === 'hecha') - (b.status === 'hecha')).slice(0, n);
    }
    return tasks.length ? tasks.map(taskLine).join('\n') : NO_MEMORY;
  },
  memory_search(store, args, cwd) {
    const query = str(args, 'query', { required: true });
    const n = lim(args);
    const sessionId = str(args, 'session');
    return lines(store.search(query, sessionId ? { sessionId, limit: n } : { cwd, limit: n }));
  },
  memory_recent(store, args, cwd) {
    const kind = str(args, 'kind');
    if (kind && !KINDS.includes(kind)) throw new Error(`kind inválido: ${kind}`);
    const n = lim(args);
    const id = str(args, 'session') ?? store.latestSession(cwd);
    return id ? lines(store.list(id, { kind, limit: n })) : NO_MEMORY;
  },
  memory_sessions(store, args, cwd) {
    const rows = store.sessions({ cwd, limit: lim(args) });
    return rows.length ? rows.map((s) => `${new Date(s.created).toISOString()} ${s.session_id} ${s.rows} filas`).join('\n') : NO_MEMORY;
  },
  reminder_list: (store, args, cwd) => lines(store.latest(cwd, { kind: 'reminder', limit: lim(args) })),
};

function save(store, args, cwd, content, kind) {
  const id = str(args, 'session') ?? store.latestSession(cwd) ?? `mcp-${new Date().toISOString()}`;
  store.add(id, { content, kind, cwd });
  return `guardado ${kind} en ${id}`;
}

async function callTool(name, args, ctx) {
  const handler = Object.hasOwn(HANDLERS, name) ? HANDLERS[name] : undefined; // never inherited names like "constructor"
  if (!handler) throw new Error(`herramienta desconocida: ${name}`);
  if (args === null || typeof args !== 'object' || Array.isArray(args)) throw new Error('"arguments" debe ser un objeto');
  const store = await openStore(ctx.dir, { create: WRITE.has(name) });
  if (!store) {
    const dir = ctx.dir ?? absoluteHome();
    if (existsSync(join(dir, 'db.sqlite'))) throw new Error(`hay memoria pero falta la clave ${join(dir, 'key')}: no se puede descifrar`);
    return NO_MEMORY;
  }
  try {
    return handler(store, args, project(ctx));
  } finally {
    store.close();
  }
}

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

// Returns the response object, or null when nothing must be sent (notifications).
export async function handleRequest(msg, ctx = {}) {
  if (msg === null || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.method !== 'string') {
    return fail(msg?.id ?? null, -32600, 'solicitud inválida');
  }
  const { id, method } = msg;
  const params = msg.params !== null && typeof msg.params === 'object' ? msg.params : {};
  const notification = id === undefined;
  switch (method) {
    case 'initialize':
      return ok(id, { protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : DEFAULT_PROTOCOL, capabilities: { tools: {} }, serverInfo: SERVER });
    case 'ping':
      return notification ? null : ok(id, {});
    case 'tools/list':
      return ok(id, { tools: TOOLS });
    case 'tools/call':
      try {
        const text = await callTool(params.name, params.arguments ?? {}, ctx);
        return ok(id, { content: [{ type: 'text', text }] });
      } catch (e) {
        return ok(id, { content: [{ type: 'text', text: `error: ${e.message}` }], isError: true });
      }
    default:
      return notification ? null : fail(id, -32601, `método no soportado: ${method}`);
  }
}

async function main() {
  const send = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);
  let chain = Promise.resolve(); // keep replies in request order
  const tooLong = () => send(fail(null, -32700, 'línea demasiado larga'));
  const queue = (fn) => (chain = chain.then(fn));
  const onLine = (text) => {
    if (!text.trim()) return;
    if (text.length > MAX_LINE) return queue(tooLong);
    queue(async () => {
      let msg;
      try {
        msg = JSON.parse(text);
      } catch {
        return send(fail(null, -32700, 'JSON inválido'));
      }
      try {
        const res = await handleRequest(msg);
        if (res) send(res);
      } catch (e) {
        console.error(`absolute-database: ${e.message}`);
        if (msg?.id !== undefined) send(fail(msg.id, -32603, 'error interno'));
      }
    });
  };
  // Manual line framing (not readline) so an endless line never grows the buffer past MAX_LINE.
  let buf = '';
  let skipping = false; // inside an oversized line already answered: drop up to its newline
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buf += chunk;
    for (let nl = buf.indexOf('\n'); nl >= 0; nl = buf.indexOf('\n')) {
      const text = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (skipping) skipping = false;
      else onLine(text);
    }
    if (buf.length > MAX_LINE) {
      if (!skipping) queue(tooLong);
      skipping = true;
      buf = '';
    }
  });
  process.stdin.on('end', () => {
    if (buf && !skipping) onLine(buf);
    queue(() => process.exit(0));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
