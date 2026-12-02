---
name: absolute-plan
description: Generate the ABSOLUTE/1 plan with numbered tasks from a confirmed GOAL, delegating to absolute-architect. Use on "plan", "planning", "split tasks", "divide the work" ("planificar", "repartir tareas", "dividir el trabajo").
---

# STEPS

1. Require a confirmed GOAL. If missing, use absolute-goal first.
2. Invoke the absolute-architect agent with the Agent tool. Pass it the literal GOAL block, without summarizing or rephrasing. If you are already the architect, do not invoke yourself: plan.
3. The architect reads the repo map, breaks the work into tasks and assigns an agent and a skill to each (rules absolute-role and absolute-multiagent).
4. Each task goes in PENDING as `T<n> [agent] [skill] description | depends: T<m>|-`. Independent tasks with disjoint edit surfaces can run in parallel.
5. If it returns `NECESITA: <question>`: ask the user with AskUserQuestion, add the answer to the GOAL and invoke again.
6. Show the plan and wait for user approval. Execute nothing before.
7. With the plan approved, generate the task list with the `absolute-tasks` skill (saved in the database, not in context).
8. Dispatch the PENDING tasks with the Agent tool, passing the GOAL's MODEL, EFFORT and SUBAGENTS, and verify each result against DONE WHEN. If ULTRACODE is yes, follow absolute-ultracode.

# DONE WHEN

- The plan starts with `ABSOLUTE/1` and has the 7 sections in order.
- Each task in PENDING has id T<n>, agent, skill and dependency.
- Each DONE WHEN criterion is covered by at least one task.
- The user approved the plan.

# OUTPUT

ABSOLUTE/1, maximum 40 lines:

```
ABSOLUTE/1
OBJ: ...
STATUS: ...
DONE:
- ...
PENDING:
- T1 [agent] [skill] description | depends: -
ARCH: ...
CMD: ...
RISK: ...
```

# LIMITS

- The plan writes no code and edits no files.
- Only agents and skills listed in the GOAL; if one is missing, note it in RISK.
- Do not mark done what no agent verified.
- Secrets and credentials: `[REDACTADO]`.
