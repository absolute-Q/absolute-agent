---
name: absolute-goal
description: Turn a request into a GOAL block with verifiable criteria and confirm it with the user. Use at the start of a task, or on "goal", "objective", "what needs to be achieved", "define scope" ("objetivo", "definir alcance").
---

# STEPS

1. Read the user's request and the repo map (rule absolute-map). Do not go file by file.
2. Infer each field the request already answers. Ask only what is missing, with AskUserQuestion, ONE question at a time, and stop to wait.
3. Write the exact block:

```
GOAL
OBJ: <objective, one line>
SCOPE: <paths or repos included>
OUT: <what is NOT touched>
DONE WHEN:
- T1: <verifiable criterion>
- T2: <verifiable criterion>
SKILLS: <comma-separated list>
AGENTS: <comma-separated list>
MODEL: <model for subagents>
EFFORT: <effort for subagents>
SUBAGENTS: <max parallel subagents>
ULTRACODE: <yes | no>
```

4. DONE WHEN: one criterion per line (T1, T2...). Each is checked with a command, a test or a read. If the user answers something vague, rephrase it as something checkable and ask for confirmation.
5. SKILLS and AGENTS come from the `absolute-initializing` table by type (feat, fix, review, pr, plan, architecture, analytics). If the topic mixes types, use the union.
6. MODEL, EFFORT and SUBAGENTS configure the subagents launched through the Agent tool (its model and effort params, max parallel subagents). The main session model and effort are changed by the user with /model and /effort.
7. ULTRACODE=yes means one agent per unit in parallel with adversarial verification (skill absolute-ultracode).
8. Show the block and ask for confirmation with AskUserQuestion: Confirm / Adjust. If the user picks Adjust, fix it and ask again.

# DONE WHEN

- The block has the GOAL line and the 10 fields (OBJ, SCOPE, OUT, DONE WHEN, SKILLS, AGENTS, MODEL, EFFORT, SUBAGENTS, ULTRACODE), in order.
- Each DONE WHEN criterion names a command, a test or a path that checks it.
- SCOPE and OUT do not overlap.
- The user confirmed the block.

# OUTPUT

Only the GOAL block, no preamble or closing. No confirmed GOAL, no plan or dispatch.

# LIMITS

- Write no code and edit no files.
- Do not invent user answers or criteria the user did not accept.
- One question at a time; subagents cannot ask: they return `NECESITA: <question>`.
- Secrets and credentials: `[REDACTADO]`.
