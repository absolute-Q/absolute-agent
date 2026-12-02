#!/usr/bin/env node
// PreCompact: prints the ABSOLUTE format as compaction instructions.
// PostCompact: stores the summary as an encrypted 'summary' row in the ABSOLUTE store.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { absoluteHome } from '../lib/absolute-crypto.mjs';
import { openStore } from '../lib/absolute-store.mjs';

const here = dirname(fileURLToPath(import.meta.url));

// Returns the text to print on stdout.
export async function handle(input, dir = absoluteHome()) {
  if (input.hook_event_name === 'PreCompact') return readFile(join(here, 'absolute-compact.md'), 'utf8');
  if (input.hook_event_name === 'PostCompact') {
    if (!input.compact_summary) throw new Error('PostCompact without compact_summary: nothing was saved.');
    const store = await openStore(dir);
    try {
      store.add(input.session_id, { kind: 'summary', role: 'assistant', content: input.compact_summary, cwd: input.cwd });
    } finally {
      store.close();
    }
    return '';
  }
  return '';
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  process.stdout.write(await handle(JSON.parse(raw)));
}

// Exit 1 is a non-blocking error: compaction proceeds and the user sees stderr.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((e) => {
    console.error(`absolute-compact: ${e.message}`);
    process.exit(1);
  });
}
