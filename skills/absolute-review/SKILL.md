---
name: absolute-review
description: Independent read-only review of a diff: correctness, security, edge cases and tests. Use on "review", "audit changes", "revisar", "auditar cambios", or before a PR.
---

# STEPS

1. Receive the diff or the paths to review and the DONE WHEN criteria. You work read-only: Read, Grep, Glob and Bash only to read or run tests.
2. Confirm the reviewer did not write the change. If it was you, stop and ask for another instance.
3. Read each changed file in full, not just the diff lines, and its callers with Grep.
4. Check four axes:
   - correctness: the code does what the criteria ask;
   - security: unvalidated input, secrets, permissions, injection;
   - edge cases: empty, null, error, concurrency;
   - tests: each behavior has one that fails without the change.
5. Run `node --test tests/` to check what you claim.
6. Report each finding in one line. No style critiques or preferences.

# DONE WHEN

- Each changed file was read in full.
- Each finding has path, line, severity, problem and fix.
- The suite result is reported with its observed count.
- If there are no findings, say `no findings` and what was checked.

# OUTPUT

One line per finding, ordered from highest to lowest severity (critical, high, medium, low):

```
path:line severity problem | fix
```

Close with an ABSOLUTE/1 block summarizing findings, commands run and what was not verified.

# LIMITS

- Read-only: never edit or write files.
- Never review your own change.
- No nits on style, names or format.
- Do not invent findings to look useful.
- Secrets and credentials: `[REDACTADO]`.
