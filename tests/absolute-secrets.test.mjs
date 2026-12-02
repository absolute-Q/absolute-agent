import test from 'node:test';
import assert from 'node:assert/strict';
import { findSecrets, redact } from '../lib/absolute-secrets.mjs';

// Samples are built at runtime so no real-looking token sits in the repository source.
const ghToken = 'gh' + 'p_' + 'a1B2c3D4'.repeat(5);
const awsKey = 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP';
const slack = 'xo' + 'xb-' + '123456789012-abcdefghijkl';
const openai = 'sk' + '-' + 'proj-' + 'Ab1Cd2Ef3Gh4Ij5Kl6Mn7';
const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'abcDEF123_-xyz'].join('.');
const pem = ['-----BEGIN RSA PRIVATE ' + 'KEY-----', 'MIIEowIBAAKCAQEA1234abcd', '-----END RSA PRIVATE ' + 'KEY-----'].join('\n');
const types = (t) => findSecrets(t).map((s) => s.type);

test('findSecrets detects known credential formats', () => {
  assert.deepEqual(types(`token ${ghToken} fin`), ['github-token']);
  assert.deepEqual(types(`id ${awsKey}`), ['aws-access-key']);
  assert.deepEqual(types(`bot ${slack}`), ['slack-token']);
  assert.deepEqual(types(`key ${openai}`), ['api-key']);
  assert.deepEqual(types(`Authorization: Bearer ${jwt}`), ['bearer-token']);
  assert.deepEqual(types(`jwt ${jwt}`), ['jwt']);
  assert.deepEqual(types(`clave:\n${pem}\nlisto`), ['private-key']);
  assert.deepEqual(types('postgres://admin:S3cr3tPass@db.local:5432/app'), ['url-credentials']);
});

test('findSecrets detects assignments of secret-looking names', () => {
  assert.deepEqual(types('DB_PASSWORD=hunter2hunter2'), ['credential-assignment']);
  assert.deepEqual(types('"apiKey": "Zx9Qw8Er7Ty6"'), ['credential-assignment']);
  assert.deepEqual(types("client_secret: 'abcd1234efgh'"), ['credential-assignment']);
});

test('findSecrets returns exact offsets, sorted, one entry per secret', () => {
  const text = `a ${ghToken} b ${awsKey} c`;
  const found = findSecrets(text);
  assert.equal(found.length, 2);
  assert.equal(text.slice(found[0].start, found[0].end), ghToken);
  assert.equal(text.slice(found[1].start, found[1].end), awsKey);
  assert.ok(found[0].start < found[1].start);
});

test('findSecrets ignores ordinary text, ids and placeholders', () => {
  for (const t of [
    'hola, ¿cómo estás? el token expira mañana',
    'commit 43e1fb354cfec8a3a0fdd4b59da0ffd47aeda57c',
    'id 123e4567-e89b-12d3-a456-426614174000',
    'max_tokens: 4096',
    'token_count=12345678',
    'password: <your-password>',
    'apiKey: process.env.API_KEY',
    'password = ${PASSWORD}',
    'api_key: [REDACTADO]',
    'secret: corto',
  ]) {
    assert.deepEqual(findSecrets(t), [], t);
  }
});

test('redact replaces every secret with [REDACTADO] and keeps the rest', () => {
  const out = redact(`a ${ghToken} b DB_PASSWORD=hunter2hunter2 c`);
  assert.equal(out, 'a [REDACTADO] b DB_PASSWORD=[REDACTADO] c');
  assert.equal(redact(`clave:\n${pem}\nlisto`), 'clave:\n[REDACTADO]\nlisto');
  assert.equal(redact('postgres://admin:S3cr3tPass@db.local/app'), 'postgres://admin:[REDACTADO]@db.local/app');
});

test('redact is idempotent and leaves clean text untouched', () => {
  const once = redact(`x ${awsKey} y`);
  assert.equal(redact(once), once);
  assert.equal(redact('texto limpio'), 'texto limpio');
});
