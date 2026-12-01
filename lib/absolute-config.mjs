// Shared config for ABSOLUTE: <ABSOLUTE_HOME>/config.json written by the installer, read by hooks.
// Sync on purpose: hooks can call it with or without await.
import { mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { absoluteHome } from './absolute-crypto.mjs';

export const DEFAULTS = { contextLimit: 150000, reminderMinutes: 30, panel: true };
const MIN_CONTEXT = 100000;

const isInt = (n, min) => Number.isInteger(n) && n >= min;

// Returns the validated config or throws a Spanish error naming the bad field.
export function validateConfig(cfg) {
  if (!isInt(cfg?.contextLimit, MIN_CONTEXT)) throw new Error(`contextLimit inválido: debe ser un entero >= ${MIN_CONTEXT}.`);
  if (!isInt(cfg?.reminderMinutes, 1)) throw new Error('reminderMinutes inválido: debe ser un entero >= 1.');
  if (cfg.panel !== undefined && typeof cfg.panel !== 'boolean') throw new Error('panel inválido: debe ser true o false.');
  return { contextLimit: cfg.contextLimit, reminderMinutes: cfg.reminderMinutes, panel: cfg.panel ?? DEFAULTS.panel };
}

// Missing, unreadable or invalid file (or field) falls back to the defaults. Never throws.
export function readConfig(dir = absoluteHome()) {
  try {
    const raw = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'));
    return {
      contextLimit: isInt(raw?.contextLimit, MIN_CONTEXT) ? raw.contextLimit : DEFAULTS.contextLimit,
      reminderMinutes: isInt(raw?.reminderMinutes, 1) ? raw.reminderMinutes : DEFAULTS.reminderMinutes,
      panel: typeof raw?.panel === 'boolean' ? raw.panel : DEFAULTS.panel,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writeConfig(dir, cfg) {
  const valid = validateConfig(cfg);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'config.json');
  writeFileSync(file, JSON.stringify(valid, null, 2) + '\n', { mode: 0o600 });
  chmodSync(file, 0o600); // mode is ignored when the file already existed
  return valid;
}
