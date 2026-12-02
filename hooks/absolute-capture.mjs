#!/usr/bin/env node
// UserPromptSubmit: stores the user prompt. Stop: stores the new assistant messages of the transcript.
// Everything goes through lib/absolute-store (encrypted). Prints nothing on stdout.
import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { absoluteHome } from '../lib/absolute-crypto.mjs';
import { redact } from '../lib/absolute-secrets.mjs';
import { openStore } from '../lib/absolute-store.mjs';

const MAX = 20_000;
const hashOf = (t) => createHash('sha256').update(t).digest('hex').slice(0, 32);
const clip = (s) => (s.length > MAX ? `${s.slice(0, MAX)}…[truncated]` : s);

// Plain text of one transcript line when it is a main-thread assistant message, else ''.
function assistantText(line) {
  let o;
  try {
    o = JSON.parse(line);
  } catch {
    return '';
  }
  if (o.type !== 'assistant' || o.isSidechain || !Array.isArray(o.message?.content)) return '';
  return redact(
    o.message.content
      .filter((b) => b?.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text)
      .join('\n')
      .trim(),
  );
}

// Reads complete JSONL lines after `from`. Returns the new assistant texts and the new byte offset.
// Synchronous on purpose: it runs inside store.tx(), where the cursor read and the cursor update must be one atomic step.
function readNew(path, from) {
  const fd = openSync(path, 'r');
  try {
    const { size } = fstatSync(fd);
    if (size < from) from = 0; // file was replaced or truncated
    const buf = Buffer.alloc(size - from);
    readSync(fd, buf, 0, buf.length, from);
    const end = buf.lastIndexOf(0x0a) + 1; // keep the partial last line for the next run
    const texts = buf.subarray(0, end).toString('utf8').split('\n').map(assistantText).filter(Boolean);
    return { texts, offset: from + end };
  } finally {
    closeSync(fd);
  }
}

// Returns '' always: hooks must not print anything.
export async function handle(input, dir = absoluteHome()) {
  const { hook_event_name: event, session_id: sid, cwd = process.cwd() } = input;
  if (!sid) return '';
  if (event === 'UserPromptSubmit') {
    if (typeof input.prompt !== 'string' || !input.prompt.trim()) return '';
    const store = await openStore(dir);
    try {
      store.add(sid, { kind: 'message', role: 'user', content: clip(redact(input.prompt)), cwd });
    } finally {
      store.close();
    }
    return '';
  }
  if (event !== 'Stop') return '';

  const store = await openStore(dir);
  try {
    // Cursor read, transcript read, dedup, adds, cursor update and marker form ONE transaction (BEGIN IMMEDIATE):
    // a concurrent Stop for the same session waits, then sees the advanced cursor and stores nothing twice.
    store.tx(() => {
      let texts = [];
      let offset = null; // persisted only after every message was stored
      if (input.transcript_path) {
        try {
          const r = readNew(input.transcript_path, store.cursor(sid));
          texts = r.texts;
          offset = r.offset;
        } catch (e) {
          console.error(`absolute-capture: unreadable transcript (${e.message})`);
        }
      }
      // A reply stored from last_assistant_message (transcript not flushed yet) leaves its hash in the session meta;
      // when the transcript catches up, its first text is that same reply: drop it once.
      const marker = store.getMeta(sid, 'fallback');
      let newMarker; // undefined: leave the marker as it is
      if (texts.length) {
        if (marker) {
          if (hashOf(clip(texts[0])) === marker) texts.shift();
          newMarker = '';
        }
      } else if (typeof input.last_assistant_message === 'string' && input.last_assistant_message.trim()) {
        // The same fallback message arrives on every Stop that finds nothing new: store it once.
        // Real transcript replies are never deduplicated (two identical "Listo." are two messages).
        const last = store.list(sid, { kind: 'message', limit: 5 }).filter((r) => r.role === 'assistant').at(-1)?.content;
        const fb = clip(redact(input.last_assistant_message.trim()));
        if (fb !== last) {
          texts = [fb];
          newMarker = hashOf(fb);
        }
      }
      for (const content of texts) store.add(sid, { kind: 'message', role: 'assistant', content: clip(content), cwd });
      if (offset !== null) store.setCursor(sid, offset, cwd);
      if (newMarker !== undefined) store.setMeta(sid, 'fallback', newMarker, cwd);
    });
  } finally {
    store.close();
  }
  return '';
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  await handle(JSON.parse(raw));
}

// Exit 1 is a non-blocking error: the session continues and the user sees stderr.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((e) => {
    console.error(`absolute-capture: ${e.message}`);
    process.exit(1);
  });
}
