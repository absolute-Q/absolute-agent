#!/usr/bin/env node
// SessionStart: injects the INIT prompt (interview, GOAL, delegation to absolute-architect) on startup and clear.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { absoluteHome } from '../lib/absolute-crypto.mjs';
import { readConfig } from '../lib/absolute-config.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const MAX = 9000;
const SOURCES = new Set(['startup', 'clear']);

// Env var wins when it is a valid integer >= 1; otherwise config.json (hooks may not see settings.json env).
function reminderMinutes(dir) {
  const n = Number(process.env.ABSOLUTE_REMINDER_MINUTES);
  return Number.isInteger(n) && n >= 1 ? n : readConfig(dir).reminderMinutes;
}

// Starts (or reuses) the localhost task panel. A failure never blocks the hook: it only changes the PANEL text.
async function panelInfo(input, dir, deps) {
  if (readConfig(dir).panel === false) return { text: 'Panel unavailable: disabled in the configuration.' };
  try {
    const ensurePanel = deps.ensurePanel ?? (await import('../web/absolute-panel.mjs')).ensurePanel;
    const { url } = await ensurePanel({ cwd: input.cwd ?? process.cwd(), dir });
    return { url, text: `Live task panel: ${url}. Show this link to the user in your first reply: it draws the active task list and lets the user complete the pending ones. Code generates it, not you.` };
  } catch (e) {
    return { text: `Panel unavailable: ${String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 80)}.` };
  }
}

// The usage-guide PDF is optional: without the file the prompt says so and the placeholder never stays in it.
function guideInfo(deps) {
  const file = deps.guidePath ?? join(here, '..', 'docs', 'absolute-flow.pdf');
  if (!existsSync(file)) return { text: 'Usage guide unavailable: docs/absolute-flow.pdf was not found.' };
  const url = pathToFileURL(file).href;
  return { url, text: `Usage guide (PDF): ${url}. Show this link to the user in your first reply.` };
}

// Returns the text to print on stdout ('' for any other source). deps.ensurePanel and deps.guidePath are injectable for tests.

export async function handle(input, dir = absoluteHome(), deps = {}) {
  if (!SOURCES.has(input.source)) return '';
  const raw = (await readFile(join(here, 'absolute-initializing.md'), 'utf8')).trim();
  const panel = await panelInfo(input, dir, deps);
  const guide = guideInfo(deps);
  const prompt = raw.replaceAll('{{REMINDER_MINUTES}}', () => String(reminderMinutes(dir))).replaceAll('{{PANEL}}', () => panel.text).replaceAll('{{GUIDE}}', () => guide.text);
  const additionalContext = prompt.slice(0, MAX);
  const out = { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } };
  // Human-facing (Spanish). A banner only: an interactive session cannot start a model turn without the user's first message.
  const parts = [panel.url && `Panel: ${panel.url}`, guide.url && `Guía (PDF): ${guide.url}`].filter(Boolean);
  if (parts.length) out.systemMessage = `ABSOLUTE listo: escribí cualquier mensaje para iniciar. ${parts.join(' · ')}`;
  return JSON.stringify(out);
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  process.stdout.write(await handle(JSON.parse(raw)));
}

// Exit 1 is a non-blocking error: the session starts and the user sees stderr.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((e) => {
    console.error(`absolute-initializing: ${e.message}`);
    process.exit(1);
  });
}
