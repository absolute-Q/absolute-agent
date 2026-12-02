// Secret detection and masking. Pure functions, no I/O: used by the guard hook (block + seal) and the capture hook (mask before storing).
// Every pattern matches only the secret itself (lookbehind for the context), so masking keeps the surrounding text.
export const MASK = '[REDACTADO]';

const PLACEHOLDER = /^(?:<|\$|\{\{|%|process\.env|env\.|os\.environ|your[-_]|xxx|\*{3}|\.{3}|\[?REDACTADO)/i;
const hasDigit = (v) => /\d/.test(v);
const looksSecret = (v) => !PLACEHOLDER.test(v) && /\d|[^A-Za-z0-9\s-]/.test(v);
const NAMES = 'password|passwd|pwd|secret|api[_-]?key|access[_-]?key|private[_-]?key|token|credentials?';

// Earlier entries win when two matches start at the same offset (a Bearer JWT is a bearer-token, not a jwt).
const PATTERNS = [
  { type: 'private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/g },
  { type: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/g },
  { type: 'aws-access-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { type: 'slack-token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { type: 'api-key', re: /\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35})\b/g },
  { type: 'bearer-token', re: /(?<=\bBearer\s+)[A-Za-z0-9._~+/=-]{20,}/gi, ok: hasDigit },
  { type: 'jwt', re: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{3,}\b/g },
  { type: 'url-credentials', re: /(?<=\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+(?=@)/gi, ok: (v) => !PLACEHOLDER.test(v) },
  { type: 'credential-assignment', re: new RegExp(`(?<=(?:${NAMES})["']?\\s*[:=]\\s*["']?)[^\\s"'\`,;]{8,}`, 'gi'), ok: looksSecret },
];

// Non-overlapping secrets in `text`, sorted by position: [{ type, start, end }].
export function findSecrets(text) {
  const all = [];
  PATTERNS.forEach(({ type, re, ok }, priority) => {
    for (const m of String(text).matchAll(re)) {
      if (!ok || ok(m[0])) all.push({ type, start: m.index, end: m.index + m[0].length, priority });
    }
  });
  all.sort((a, b) => a.start - b.start || a.priority - b.priority || b.end - a.end);
  const out = [];
  let last = -1;
  for (const { type, start, end } of all) {
    if (start >= last) {
      out.push({ type, start, end });
      last = end;
    }
  }
  return out;
}

// `text` with every secret replaced by [REDACTADO].
export function redact(text) {
  const s = String(text);
  let out = '';
  let at = 0;
  for (const { start, end } of findSecrets(s)) {
    out += s.slice(at, start) + MASK;
    at = end;
  }
  return out + s.slice(at);
}
