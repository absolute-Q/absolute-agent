// Task list on top of the encrypted store.
// Append-only: every change is a new 'task' row (JSON string, encrypted); the newest row per task id wins.
export const STATUSES = ['pending', 'in_progress', 'done', 'blocked'];
// Rows written before the English statuses keep their Spanish value: they are normalized on read and accepted as input, never rewritten.
const LEGACY = { pendiente: 'pending', en_curso: 'in_progress', hecha: 'done', bloqueada: 'blocked' };
export const normalizeStatus = (s) => (typeof s === 'string' && Object.hasOwn(LEGACY, s) ? LEGACY[s] : s);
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
    if (t?.id && !seen.has(t.id)) seen.set(t.id, { ...t, status: normalizeStatus(t.status), ts: row.ts });
  }
  const all = [...seen.values()].sort((a, b) => num(a.id) - num(b.id));
  const want = normalizeStatus(status);
  return want ? all.filter((t) => t.status === want) : all;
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
  if (typeof title !== 'string' || !title.trim()) throw new Error('title is required');
  if (!FLOWS.includes(flow)) throw new Error(`invalid flow: ${flow} (${FLOWS.join(', ')})`);
  if (!Array.isArray(depends)) throw new Error('depends must be a list of ids');
  const deps = [...new Set(depends)];
  if (deps.length > MAX_DEPENDS) throw new Error(`depends accepts at most ${MAX_DEPENDS} ids`);
  return store.tx(() => {
    const before = store.skipped();
    const existing = listTasks(store, { cwd });
    // An unreadable row may hold the newest id: continuing would hand that id out twice.
    if (store.skipped() > before) throw new Error('the task list has unreadable rows; check the key or the database before adding');
    const missing = deps.filter((d) => !existing.some((t) => t.id === d));
    if (missing.length) throw new Error(`depends on missing tasks: ${missing.join(', ')}`);
    const id = `T${Math.max(0, ...existing.map((t) => num(t.id))) + 1}`;
    return save(store, cwd, sessionId, { id, title: cap(title.trim(), 500), flow, agent: cap(agent, 100), depends: deps, doneWhen: cap(doneWhen, 1000), status: 'pending', note: '' });
  });
}

export function updateTask(store, { cwd, sessionId, id, status: input, note }) {
  const status = normalizeStatus(input);
  if (note !== undefined && note !== null && typeof note !== 'string') throw new Error('note must be a string');
  if (!STATUSES.includes(status)) throw new Error(`invalid status: ${status} (${STATUSES.join(', ')})`);
  return store.tx(() => {
    const cur = listTasks(store, { cwd }).find((t) => t.id === id);
    if (!cur) throw new Error(`task not found: ${id}`);
    const { ts, ...task } = cur;
    return save(store, cwd, sessionId, { ...task, status, note: note == null ? cur.note : cap(note, 2000) });
  });
}
