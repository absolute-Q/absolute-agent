#!/usr/bin/env node
// UserPromptSubmit: blocks a prompt that carries raw secrets. The secrets are sealed in the vault first,
// and the user gets a warning with a masked copy of the prompt to resend. The secret never reaches the model.
import { fileURLToPath } from 'node:url';
import { absoluteHome } from '../lib/absolute-crypto.mjs';
import { findSecrets, redact } from '../lib/absolute-secrets.mjs';
import { openStore } from '../lib/absolute-store.mjs';

const block = (reason) => JSON.stringify({ decision: 'block', reason });

// Returns '' to let the prompt through, or the JSON that blocks it.
export async function handle(input, dir = absoluteHome()) {
  if (input.hook_event_name !== 'UserPromptSubmit' || typeof input.prompt !== 'string') return '';
  const found = findSecrets(input.prompt);
  if (!found.length) return '';

  const types = [...new Set(found.map((f) => f.type))].join(', ');
  const head = `ABSOLUTE bloqueó tu mensaje: contiene ${found.length} dato(s) sensible(s) en crudo (${types}).`;
  const tail = `Reenviá el mensaje sin el valor real. Copia enmascarada:\n\n${redact(input.prompt)}`;
  let store;
  try {
    store = await openStore(dir);
    const ids = found.map((f) => store.vaultAdd(f.type, input.prompt.slice(f.start, f.end), input.session_id ?? null));
    return block(`${head}\nQuedaron cifrados (AES-256-GCM) en la bóveda local (#${ids.join(', #')}) antes de continuar; el agente no los vio.\n${tail}`);
  } catch (e) {
    // Fail closed: the prompt stays blocked even when the vault cannot be written.
    return block(`${head}\nNO se pudo cifrar (${e.message}): no se guardó nada.\n${tail}`);
  } finally {
    store?.close();
  }
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const out = await handle(JSON.parse(raw));
  if (out) process.stdout.write(out);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((e) => {
    console.error(`absolute-guard: ${e.message}`);
    process.exit(1);
  });
}
