---
name: absolute-feat
description: Build a new function test-first, in small slices. Use on "implement", "add", "new function", "feature", "build" ("implementar", "agregar", "nueva función", "construir").
---

# STEPS

1. Read the task, its DONE WHEN criteria and the allowed paths. Touch nothing outside them.
2. Search with Grep and Glob for existing helpers and patterns. Reuse them; do not reimplement what exists.
3. Split the work into small slices, each with one observable behavior.
4. For each slice:
   - RED: write a failing test and run it (`node --test tests/<file>`). Confirm it fails for the expected reason.
   - GREEN: write the minimal code that passes it. Run it.
   - REFACTOR: clean up without changing behavior. Run it again.
5. Each new command, option or message updates its help and its documentation.
6. When done, run the focused test and the full suite (`node --test tests/`).
7. Run the `absolute-testing` skill and record the result with `task_update` (rule absolute-task).
8. Hand the change to absolute-review. Do not review yourself.

# DONE WHEN

- Each requested behavior has a test that was seen failing and then passing.
- The focused test and the full suite pass; observed counts are reported.
- No file outside the allowed paths changed.
- Help and docs cover what is new.

# OUTPUT

ABSOLUTE/1 with what was observed:

```
ABSOLUTE/1
OBJ: <function built>
STATUS: <done | partial | blocked>
DONE:
- <slice>: RED seen, GREEN seen
PENDING: -
ARCH: <paths touched>
CMD: node --test tests/
RISK: <what was not verified>
```

# LIMITS

- No failing test first, no production code. If no runner applies, state the exception.
- Do not add functions, options or dependencies nobody asked for.
- Do not declare a result you did not run.
- Secrets and credentials: `[REDACTADO]`.
