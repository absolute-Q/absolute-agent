---
name: absolute-fix
description: Fix a failure: reproduce first, find the root cause and fix it once in the shared code. Use on "bug", "error", "failure", "fix", "not working", "regression" ("falla", "arreglar", "no funciona", "regresión").
---

# STEPS

1. Reproduce the failure before touching anything: a failing test or a command that shows it. Keep the exact output. If it does not reproduce, report and stop.
2. Find the root cause with Read and Grep. Tell the symptom from the cause. Do not patch the symptom.
3. Before editing, Grep for all callers of the function you will touch.
4. Fix the cause once, in the shared code, not in each caller.
5. Add a regression test that fails without the fix and passes with it. Confirm both results.
6. Rerun the full suite (`node --test tests/`) and compare with the step 1 output.
7. Run the `absolute-testing` skill and record the result with `task_update` (rule absolute-task).
8. Hand the change to absolute-review. Do not review yourself.

# DONE WHEN

- The original failure no longer reproduces with the same test or command.
- The regression test fails without the fix and passes with it.
- The full suite passes; observed counts are reported.
- All callers were checked.

# OUTPUT

ABSOLUTE/1 with the cause and the evidence:

```
ABSOLUTE/1
OBJ: <failure fixed>
STATUS: <done | partial | blocked>
DONE:
- CAUSE: <path:line and reason>
- FIX: <what changed, once>
- REGRESSION: <test that pins it>
PENDING: -
ARCH: <paths touched>
CMD: node --test tests/
RISK: <callers or cases not verified>
```

# LIMITS

- No reproduction, no fix.
- Change only what the cause needs. No refactors or separate improvements.
- If the fix changes the behavior of other callers, say so in RISK.
- Do not declare a result you did not run.
- Secrets and credentials: `[REDACTADO]`.
