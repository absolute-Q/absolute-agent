---
name: absolute-ultracode
description: Intensive mode: split into independent units with one agent per unit in parallel and adversarial verification until nothing new appears. Use with ULTRACODE yes or on "ultracode", "in depth", "maximum verification" ("a fondo", "máxima verificación").
---

# STEPS

1. Start from a confirmed GOAL with ULTRACODE yes and an approved plan.
2. Split the work into independent units: each with its code, tests and docs, and with disjoint edit surfaces. Dependent work goes in sequence.
3. Launch one agent per unit, in parallel, with the Agent tool, using the GOAL's MODEL and EFFORT and at most SUBAGENTS in parallel. Pass each one the task, DONE WHEN, the allowed paths and the skills. A unit that needs the same file as another does not run in parallel.
4. When they finish, run a seam check with the full suite (`node --test tests/`).
5. Adversarial verification: launch independent reviewers with absolute-review, who never review what they wrote. Their job is to break the change, not approve it.
6. Fix the findings with absolute-fix and repeat the review round on what was fixed.
7. Stop when a full round finds nothing new, or when the user asks.

# DONE WHEN

- Each unit meets its DONE WHEN, checked with a command.
- The full suite passes after joining the units.
- The last adversarial round produced no new findings.
- Everything discarded or not verified is reported.

# OUTPUT

ABSOLUTE/1: in DONE, the units and rounds with their result; in RISK, what was discarded and why.

# LIMITS

- No shortcuts: do not skip the adversarial round.
- One fix round per finding; do not repeat the same one without a new hypothesis.
- No overlapping surfaces between parallel agents.
- Report what was discarded. Never hide it.
- Secrets and credentials: `[REDACTADO]`.
