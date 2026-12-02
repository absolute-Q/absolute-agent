---
name: absolute-tasks
description: Generate the task list of a GOAL or plan and save it in the database. Use when a plan is approved, when new work arrives or when a list is missing; keywords: tasks, task list, backlog, todo ("tareas", "lista de tareas").
---

# STEPS

1. Start from the confirmed GOAL or the approved plan (`absolute-plan`). Check what is already saved with `task_list` to avoid duplicates.
2. Break down into small, verifiable tasks. Each solves a complete unit: behavior, test and documentation.
3. For each task define:
   - title: verb and object, one line
   - flow: plan, feat, review, fix or pr
   - agent: per `absolute-role`
   - depends: ids of previous tasks or `-`
   - DONE WHEN: verifiable criterion
4. Order: independent first, dependent after. Independent ones can run in parallel with disjoint edit surfaces.
5. Save each task with `task_add` (absolute-database MCP tool). Tasks start as `pending`.
6. Show the list in ABSOLUTE/1 and wait for approval before executing.
7. After each feat or fix in the list, `absolute-testing` and then `task_update`.

# DONE WHEN

- All GOAL tasks are saved, with no duplicates.
- Each task has flow, agent, dependencies and a verifiable criterion.
- `task_list` returns all open tasks and the 10 most recent done ones, by id (cap 100, max 200 with `limit`); older done tasks are not listed.

# OUTPUT

```
ABSOLUTE/1
OBJ: <GOAL objective>
STATUS: <n tasks saved, m pending>
DONE: -
PENDING:
- T<n> [agent] [flow] title | depends: T<m>|-
ARCH: -
CMD: task_list
RISK: <assumptions, tasks without a clear criterion>
```

# LIMITS

- The list lives in the database, not in a file or long text. The local panel shows it; code generates it.
- No vague tasks: without a verifiable criterion it is not saved.
- Valid statuses: `pending`, `in_progress`, `done`, `blocked`.
