// Task list on top of the encrypted store.
// Append-only: every change is a new 'task' row (JSON string, encrypted); the newest row per task id wins.
export const STATUSES = ['pendiente', 'en_curso', 'hecha', 'bloqueada'];
export const FLOWS = ['plan', 'feat', 'review', 'fix', 'pr'];

const num = (id) => Number(String(id).replace(/^T/, ''));
const today = () => new Date().toISOString().slice(0, 10);

// Current state of every task of the project, ordered by id.
export function listTasks(store, { cwd, status } = {}) {
  const seen = new Map();
  for (const row of store.latest(cwd, { kind: 'task', limit: 100_000 })) {
    let t;
    try {
      t = JSON.parse(row.content);
    } catch {
      continue;
    }
    if (t?.id && !seen.has(t.id)) seen.set(t.id, { ...t, ts: row.ts });
  }
  const all = [...seen.values()].sort((a, b) => num(a.id) - num(b.id));
  return status ? all.filter((t) => t.status === status) : all;
}

export function summary(tasks) {
  const s = { total: tasks.length };
  for (const k of STATUSES) s[k] = tasks.filter((t) => t.status === k).length;
  return s;
}

function save(store, cwd, sessionId, task) {
  store.add(sessionId ?? store.latestSession(cwd) ?? `tasks-${today()}`, { kind: 'task', role: 'assistant', content: JSON.stringify(task), cwd });
  return task;
}

const MAX_DEPENDS = 50;
const cap = (v, n) => String(v).slice(0, n);

// Both writes read the current state and append in one BEGIN IMMEDIATE, so parallel processes never share an id or a stale read.
export function addTask(store, { cwd, sessionId, title, flow = 'feat', agent = '', depends = [], doneWhen = '' }) {
  if (typeof title !== 'string' || !title.trim()) throw new Error('title es obligatorio');
  if (!FLOWS.includes(flow)) throw new Error(`flow inválido: ${flow} (${FLOWS.join(', ')})`);
  if (!Array.isArray(depends)) throw new Error('depends debe ser una lista de ids');
  const deps = [...new Set(depends)];
  if (deps.length > MAX_DEPENDS) throw new Error(`depends admite como máximo ${MAX_DEPENDS} ids`);
  return store.tx(() => {
    const before = store.skipped();
    const existing = listTasks(store, { cwd });
    // An unreadable row may hold the newest id: continuing would hand that id out twice.
    if (store.skipped() > before) throw new Error('la lista de tareas tiene filas ilegibles; revisa la clave o la base antes de añadir');
    const missing = deps.filter((d) => !existing.some((t) => t.id === d));
    if (missing.length) throw new Error(`depende de tareas inexistentes: ${missing.join(', ')}`);
    const id = `T${Math.max(0, ...existing.map((t) => num(t.id))) + 1}`;
    return save(store, cwd, sessionId, { id, title: cap(title.trim(), 500), flow, agent: cap(agent, 100), depends: deps, doneWhen: cap(doneWhen, 1000), status: 'pendiente', note: '' });
  });
}

export function updateTask(store, { cwd, sessionId, id, status, note }) {
  if (note !== undefined && note !== null && typeof note !== 'string') throw new Error('note debe ser un texto');
  if (!STATUSES.includes(status)) throw new Error(`status inválido: ${status} (${STATUSES.join(', ')})`);
  return store.tx(() => {
    const cur = listTasks(store, { cwd }).find((t) => t.id === id);
    if (!cur) throw new Error(`tarea inexistente: ${id}`);
    const { ts, ...task } = cur;
    return save(store, cwd, sessionId, { ...task, status, note: note == null ? cur.note : cap(note, 2000) });
  });
}
