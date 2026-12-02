// Shared crypto for ABSOLUTE: gzip + AES-256-GCM, key kept in a 0600 file.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { existsSync } from 'node:fs';
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const absoluteHome = () => process.env.ABSOLUTE_HOME ?? join(homedir(), '.absolute');

// Returns the key, or null when none exists (never creates one). A key that is not exactly 32 bytes is an error:
// an empty or truncated file would otherwise surface later as an opaque "Invalid key length" on every seal.
export async function readKey(dir) {
  const path = join(dir, 'key');
  const key = await readFile(path).catch((e) => {
    if (e.code === 'ENOENT') return null;
    throw e;
  });
  if (key && key.length !== 32) throw new Error(`The key ${path} has ${key.length} bytes and must have exactly 32: it is empty or truncated. Restore the key from a backup.`);
  return key;
}

// shortcut: key lives in a 0600 file next to the data; upgrade to an OS keyring if the threat model includes local readers.
// Never replaces a lost key: a new one would leave every existing row undecryptable.
export async function loadKey(dir) {
  const hadDb = existsSync(join(dir, 'db.sqlite')); // checked before the key: a racing creator writes the key first
  const existing = await readKey(dir);
  if (existing) return existing;
  if (hadDb) throw new Error(`Memory exists (${join(dir, 'db.sqlite')}) but the key ${join(dir, 'key')} is missing: a new one is not created because it would make the stored data unreadable. Restore the key from a backup.`);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  // Write a private temp file and hard-link it into place: the key appears whole or not at all (EEXIST: another creator won).
  const tmp = join(dir, `key.${process.pid}.tmp`);
  await writeFile(tmp, randomBytes(32), { flag: 'w', mode: 0o600 });
  try {
    await link(tmp, join(dir, 'key'));
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  } finally {
    await unlink(tmp).catch(() => {});
  }
  return readKey(dir);
}

// Layout: iv(12) | tag(16) | ciphertext of gzip(JSON).
export function seal(key, value) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(gzipSync(JSON.stringify(value))), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}

export function open(key, buf) {
  const b = Buffer.from(buf);
  const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(gunzipSync(Buffer.concat([d.update(b.subarray(28)), d.final()])));
}
