---
name: absolute-architecture
description: Design before building: components, data flow, interfaces and tradeoffs, with the decision recorded. Use on "architecture", "design", "how to structure", "technical decision", "tradeoffs" ("arquitectura", "diseño", "cómo estructurar", "decisión técnica").
---

# STEPS

1. Read the repo map (rule absolute-map) and the code the design will touch, with Read, Grep and Glob. Do not design on assumptions.
2. Define the problem and the constraints in two lines.
3. List the components and their responsibility. One responsibility per component.
4. Trace the data flow: who calls whom, what each reads and writes.
5. Fix the interfaces: signatures, formats and errors at the boundaries between components.
6. Compare at most 2 options, with cost and gain of each. If there is only one reasonable option, say so.
7. Choose one and record the decision in 5 lines (see OUTPUT).
8. If a product decision is open, ask it with AskUserQuestion, one at a time, and stop to wait.

# DONE WHEN

- Each component, interface and flow names real repo paths or new paths declared as new.
- At most 2 options are compared, each with cost and gain.
- The decision takes 5 lines and fits in DONE.
- RISK names what was not verified.

# OUTPUT

ABSOLUTE/1. The decision goes in DONE, in 5 lines:

```
- DECISION: <chosen option>
- WHY: <reason>
- COST: <what is paid>
- REJECTED: <other option and reason>
- REVERT: <how to undo it>
```

Components go in ARCH and build steps in PENDING.

# LIMITS

- Write no code and edit no files: design only.
- Do not invent technologies or dependencies the repo does not use without declaring the cost.
- Do not widen the GOAL scope.
- Secrets and credentials: `[REDACTADO]`.
