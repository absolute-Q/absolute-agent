---
name: absolute-translate
description: One-time procedure to translate static agent-facing files (rules, skills, agents, hook md, docs) to English so the agent stops translating on every read. Use on "translate", "to English", "traducir", "pasar a inglés", "idioma de los archivos".
---

# STEPS

1. List candidate files: rules, skills, agents, hook md and docs the agent reads. Skip code, tests and human-facing docs.
2. Translate each file in place, yourself. Keep file names, skill and agent names, code, commands, paths and frontmatter keys verbatim. Keep each file as short or shorter.
3. Keep machine tokens consistent with the glossary. Never rename a persisted value without a migration.
4. In frontmatter `description`, write English triggers; keep the original-language trigger words quoted as extra triggers.
5. Verify with grep that no source-language prose remains (accents, common words) in the translated files.
6. Run `node --test tests/`; the format and tests must still pass.
7. Report counts: files translated, files skipped, leftovers.

# DONE WHEN

- Every candidate file is in English, except quoted triggers.
- Names, code, paths, commands and frontmatter keys are unchanged.
- The grep check finds no leftover prose; leftovers are listed.
- `node --test tests/` passes; counts observed.
- Example count: skills go from 11 to 12.

# OUTPUT

ABSOLUTE/1:

```
ABSOLUTE/1
OBJ: <files translated to English>
STATUS: <done | partial | blocked>
DONE:
- <n> files translated | grep leftovers: <n>
PENDING:
- <files skipped or left>
ARCH: <paths touched>
CMD: node --test tests/ -> <passed>/<total>
RISK: <glossary tokens changed, unverified>
```

# LIMITS

- The agent translates by itself: no MCP and no external translation API (it would send user data out; rule absolute-hash).
- Never translate code, identifiers, secrets or user data.
- Chat replies stay in the user's language.
- Secrets and credentials: `[REDACTADO]`.
