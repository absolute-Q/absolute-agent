#!/usr/bin/env node
// SessionStart: injects the INIT prompt (interview, GOAL, delegation to absolute-architect) on startup and clear.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
  if (readConfig(dir).panel === false) return { text: 'Panel no disponible: desactivado en la configuración.' };
  try {
    const ensurePanel = deps.ensurePanel ?? (await import('../web/absolute-panel.mjs')).ensurePanel;
    const { url } = await ensurePanel({ cwd: input.cwd ?? process.cwd(), dir });
    return { url, text: `Panel de tareas en vivo: ${url}. Muéstrale este enlace al usuario en tu primera respuesta: ahí se dibuja la lista de tareas activa y se completan las pendientes. Lo genera código, no tú.` };
  } catch (e) {
    return { text: `Panel no disponible: ${String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 80)}.` };
  }
}

// Returns the text to print on stdout ('' for any other source). deps.ensurePanel is injectable for tests.
export async function handle(input, dir = absoluteHome(), deps = {}) {
  if (!SOURCES.has(input.source)) return '';
  const raw = (await readFile(join(here, 'absolute-initializing.md'), 'utf8')).trim();
  const panel = await panelInfo(input, dir, deps);
  const prompt = raw.replaceAll('{{REMINDER_MINUTES}}', () => String(reminderMinutes(dir))).replaceAll('{{PANEL}}', () => panel.text);
  const additionalContext = prompt.slice(0, MAX);
  const out = { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } };
  if (panel.url) out.systemMessage = `ABSOLUTE panel: ${panel.url}`;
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
