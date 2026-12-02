#!/usr/bin/env node
// SessionStart: restores this project's latest ABSOLUTE summary, reminders and open tasks from the encrypted store.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { absoluteHome } from '../lib/absolute-crypto.mjs';
import { openStore } from '../lib/absolute-store.mjs';
import { listTasks } from '../lib/absolute-tasks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const MAX = 9_000; // SessionStart additionalContext is capped at 10000 characters per string
const SOURCES = ['startup', 'resume', 'clear'];
const OPEN = ['pending', 'in_progress']; // listTasks already normalizes legacy Spanish statuses
const MAX_TASKS = 8;

// Returns the text to print on stdout ('' when there is nothing to restore).
export async function handle(input, dir = absoluteHome()) {
  // After a compaction the native summary (already ABSOLUTE/1) is in context: injecting it again would duplicate it.
  if (!SOURCES.includes(input.source)) return '';
  const cwd = input.cwd ?? process.cwd();
  const store = await openStore(dir, { create: false });
  if (!store) {
    if (existsSync(join(dir, 'db.sqlite'))) throw new Error(`Memory exists but ${join(dir, 'key')} is missing: it cannot be decrypted.`);
    return '';
  }
  let summary, reminders, tasks;
  try {
    summary = store.latest(cwd, { kind: 'summary' })[0];
    reminders = store.latest(cwd, { kind: 'reminder', limit: 5 });
    tasks = listTasks(store, { cwd }).filter((t) => OPEN.includes(t.status)).slice(0, MAX_TASKS);
  } finally {
    store.close();
  }
  if (!summary && !reminders.length && !tasks.length) return '';
  const ts = new Date((summary ?? reminders[0] ?? tasks[0]).ts).toISOString();
  const head = (await readFile(join(here, 'absolute-resume.md'), 'utf8')).trim().replace('{ts}', ts);
  const rem = reminders.length ? `\n\nREMINDERS\n${reminders.map((r) => `- ${String(r.content).slice(0, 400)}`).join('\n')}` : '';
  const todo = tasks.length ? `\n\nPENDING TASKS\n${tasks.map((t) => `- ${t.id} [${t.status}] ${String(t.title).replace(/\s+/g, ' ').slice(0, 160)}`).join('\n')}` : '';
  const body = summary ? `\n\n${String(summary.content).slice(0, Math.max(0, MAX - head.length - rem.length - todo.length - 2))}` : '';
  const additionalContext = `${head}${body}${rem}${todo}`.slice(0, MAX);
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
    console.error(`absolute-resume: ${e.message}`);
    process.exit(1);
  });
}
