---
name: absolute-pr
description: Prepare a change for delivery: green suite, conventional commit message and summary. Use on "pr", "pull request", "commit", "deliver", "prepare delivery" ("entregar", "preparar entrega").
---

# STEPS

1. Confirm absolute-review reviewed the change and no critical or high findings remain open. If missing, stop.
2. Run the full suite (`node --test tests/`). It must be green; note the observed count.
3. List what changes with `git status` and `git diff --stat`. Check only SCOPE files are present and no secrets.
4. Write the conventional commit message: `type(scope): description` with type feat, fix, docs, refactor, test or chore. No AI attribution or Co-Authored-By lines.
5. Write the change summary in ABSOLUTE/1.
6. Show message and summary to the user. Ask explicit permission with AskUserQuestion before any commit, push, merge or PR.

# DONE WHEN

- The suite passed and the count is reported.
- The message follows the conventional format.
- The summary covers each DONE WHEN criterion of the GOAL.
- No file outside SCOPE enters the change.

# OUTPUT

ABSOLUTE/1:

```
ABSOLUTE/1
OBJ: <goal of the change>
STATUS: <suite green or not, count>
DONE:
- <verified result>
PENDING:
- <user permission for commit/push/PR>
ARCH: <paths changed>
CMD: node --test tests/
RISK: <what was not verified>
```

Plus the proposed commit message.

# LIMITS

- Never push, merge or open a PR without explicit user permission.
- Never rewrite history or force anything.
- Never include secrets: `[REDACTADO]`.
- Do not declare green what you did not run.
