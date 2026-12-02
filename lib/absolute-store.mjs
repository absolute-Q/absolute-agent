// ABSOLUTE memory store: local SQLite (node:sqlite), one table per session, encrypted content.
// Plain metadata: session id, cwd hash, timestamps, kind and role. Content is always sealed.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { absoluteHome, loadKey, open, readKey, seal } from './absolute-crypto.mjs';

const hash = (s) => createHash('sha256').update(String(s)).digest('hex').slice(0, 16);
export const cwdHash = (cwd) => hash(cwd);
export const KINDS = ['message', 'reminder', 'summary', 'map', 'task'];

// create:false returns null (and creates nothing) when the database or key does not exist yet.
// readOnly:true (implies create:false) opens the file read-only for diagnostics: no chmod, no CREATE TABLE, no migration, no writes.
export async function openStore(dir = absoluteHome(), { create = true, readOnly = false } = {}) {
  const path = join(dir, 'db.sqlite');
  if (readOnly) create = false;
  if (!create && !(existsSync(path) && (await readKey(dir)))) return null;
  const key = create ? await loadKey(dir) : await readKey(dir);
  if (!readOnly) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path, { readOnly });
  if (!readOnly) chmodSync(path, 0o600);
  db.exec('PRAGMA busy_timeout = 5000'); // parallel hooks wait for the write lock instead of failing
  if (!readOnly) db.exec(`CREATE TABLE IF NOT EXISTS sessions (
    table_name TEXT PRIMARY KEY, session_id TEXT UNIQUE NOT NULL, cwd_hash TEXT NOT NULL,
    created INTEGER NOT NULL, cursor INTEGER NOT NULL DEFAULT 0)`);
  // Vault: secrets the guard hook caught in prompts. Separate from sessions, so memory search and listings never reach it.
  if (!readOnly) db.exec(`CREATE TABLE IF NOT EXISTS vault (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, type TEXT NOT NULL, session_id TEXT, value BLOB NOT NULL)`);
  if (!readOnly && !db.prepare('PRAGMA table_info(sessions)').all().some((c) => c.name === 'meta')) {
    try {
      db.exec('ALTER TABLE sessions ADD COLUMN meta TEXT'); // databases created before meta existed
    } catch (e) {
      if (!/duplicate column/i.test(e.message)) throw e; // another process migrated first
    }
  }

  const hasVault = () => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'vault'").get(); // read-only opens of older databases
  const tableOf = (sessionId) => `s_${hash(sessionId)}`;
  const known = (sessionId) => db.prepare('SELECT * FROM sessions WHERE session_id = ?').get(sessionId);
  const decode = (r, session_id) => ({ id: r.id, ts: r.ts, kind: r.kind, role: r.role, content: open(key, r.content), session_id });

  // A row that fails to decrypt is skipped and counted; when every row seen in one call (list, latest or search) fails (wrong key) the first error is thrown.
  let skipped = 0;
  const decoder = () => {
    let tried = 0, failed = 0, first;
    return {
      row(r, sid) {
        tried++;
        try {
          return decode(r, sid);
        } catch (e) {
          failed++;
          skipped++;
          first ??= e;
          return null;
        }
      },
      done() {
        if (tried && failed === tried) throw first;
      },
    };
  };

  function ensureSession(sessionId, cwd = process.cwd()) {
    const table = tableOf(sessionId);
    db.exec(`CREATE TABLE IF NOT EXISTS ${table} (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, kind TEXT NOT NULL, role TEXT NOT NULL, content BLOB NOT NULL)`);
    db.prepare('INSERT OR IGNORE INTO sessions (table_name, session_id, cwd_hash, created) VALUES (?, ?, ?, ?)').run(table, sessionId, hash(cwd), Date.now());
    return table;
  }
  const metaPath = (k) => {
    if (!/^\w+$/.test(k)) throw new Error(`invalid meta key: ${k}`);
    return `$.${k}`;
  };

  const sessionRows = (where, ...args) => db.prepare(`SELECT * FROM sessions ${where} ORDER BY created DESC, rowid DESC`).all(...args);

  function listWith(d, sessionId, { kind, limit = 50 } = {}) {
    const s = known(sessionId);
    if (!s) return [];
    const rows = kind
      ? db.prepare(`SELECT * FROM ${s.table_name} WHERE kind = ? ORDER BY id DESC LIMIT ?`).all(kind, limit)
      : db.prepare(`SELECT * FROM ${s.table_name} ORDER BY id DESC LIMIT ?`).all(limit);
    return rows.reverse().map((r) => d.row(r, sessionId)).filter(Boolean);
  }

  return {
    ensureSession,
    add(sessionId, { content, kind = 'message', role = 'assistant', cwd, ts = Date.now() }) {
      if (!KINDS.includes(kind)) throw new Error(`invalid kind: ${kind}`);
      const table = ensureSession(sessionId, cwd);
      return Number(db.prepare(`INSERT INTO ${table} (ts, kind, role, content) VALUES (?, ?, ?, ?)`).run(ts, kind, role, seal(key, content)).lastInsertRowid);
    },
    // Newest `limit` rows of one session, in chronological order.
    list: (sessionId, opts) => {
      const d = decoder();
      const out = listWith(d, sessionId, opts);
      d.done();
      return out;
    },
    // Newest rows of a kind across the sessions of one project, newest first. shortcut: decrypts in memory, no SQL over ciphertext.
    latest(cwd, { kind, limit = 1 } = {}) {
      const out = [];
      const d = decoder();
      for (const s of sessionRows('WHERE cwd_hash = ?', hash(cwd))) {
        for (const r of listWith(d, s.session_id, { kind, limit }).reverse()) out.push(r);
        if (out.length >= limit) break;
      }
      d.done();
      return out.slice(0, limit);
    },
    // Case-insensitive substring search over decrypted content. shortcut: full scan, upgrade to a blind index if the store grows large.
    search(query, { sessionId, cwd, limit = 20 } = {}) {
      const q = String(query).toLowerCase();
      const sessions = sessionId ? sessionRows('WHERE session_id = ?', sessionId) : cwd ? sessionRows('WHERE cwd_hash = ?', hash(cwd)) : sessionRows('');
      const out = [];
      const d = decoder();
      for (const s of sessions) {
        for (const r of db.prepare(`SELECT * FROM ${s.table_name} ORDER BY id DESC`).all()) {
          const row = d.row(r, s.session_id);
          if (row && String(row.content).toLowerCase().includes(q)) out.push(row);
          if (out.length >= limit) {
            d.done();
            return out;
          }
        }
      }
      d.done();
      return out;
    },
    sessions({ cwd, limit = 20 } = {}) {
      const rows = cwd ? sessionRows('WHERE cwd_hash = ?', hash(cwd)) : sessionRows('');
      return rows.slice(0, limit).map((s) => ({
        session_id: s.session_id,
        created: s.created,
        rows: db.prepare(`SELECT COUNT(*) AS n FROM ${s.table_name}`).get().n,
      }));
    },
    latestSession(cwd) {
      return sessionRows('WHERE cwd_hash = ?', hash(cwd))[0]?.session_id ?? null;
    },
    cursor: (sessionId) => known(sessionId)?.cursor ?? 0,
    setCursor(sessionId, n, cwd) {
      ensureSession(sessionId, cwd);
      db.prepare('UPDATE sessions SET cursor = ? WHERE session_id = ?').run(n, sessionId);
    },
    // Seals one secret. Returns its vault id.
    vaultAdd: (type, value, sessionId = null) =>
      Number(db.prepare('INSERT INTO vault (ts, type, session_id, value) VALUES (?, ?, ?, ?)').run(Date.now(), type, sessionId, seal(key, value)).lastInsertRowid),
    // Metadata only (never the value), oldest first.
    vaultList: () => (hasVault() ? db.prepare('SELECT id, ts, type, session_id FROM vault ORDER BY id').all().map((r) => ({ ...r })) : []),
    vaultGet(id) {
      const r = hasVault() ? db.prepare('SELECT * FROM vault WHERE id = ?').get(id) : null;
      return r ? { id: r.id, ts: r.ts, type: r.type, session_id: r.session_id, value: open(key, r.value) } : null;
    },
    skipped: () => skipped,
    // Runs fn inside BEGIN IMMEDIATE ... COMMIT (ROLLBACK on throw). Not re-entrant.
    tx(fn) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const r = fn();
        db.exec('COMMIT');
        return r;
      } catch (e) {
        try {
          db.exec('ROLLBACK');
        } catch {}
        throw e;
      }
    },
    getMeta(sessionId, k) {
      const m = known(sessionId)?.meta;
      return (m ? JSON.parse(m)[k] : undefined) ?? null;
    },
    setMeta(sessionId, k, value, cwd) {
      const path = metaPath(k);
      ensureSession(sessionId, cwd);
      db.prepare("UPDATE sessions SET meta = json_set(COALESCE(meta, '{}'), ?, ?) WHERE session_id = ?").run(path, value, sessionId);
    },
    close: () => db.close(),
  };
}
