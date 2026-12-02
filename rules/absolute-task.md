# ABSOLUTE task: everything goes through the task list

- The task list lives in the encrypted database (absolute-database MCP), not in context or files. Same logic as memory: save it there and query it when needed.
- Before starting any work: `task_list`. No task in the list, no work.
- New work, including what is found along the way: `task_add` first, then work.
- When starting a task: `task_update` to `in_progress`. One `in_progress` task per agent.
- A task becomes `done` only with its DONE WHEN verified and the `absolute-test` tests green. The note carries the evidence: command and counts.
- Blocked: `task_update` to `blocked` with the reason in the note. Do not leave it `in_progress`.
- When closing a plan, a feat or a fix: `task_list` and confirm none is left `in_progress` by oversight.
- At session start, check the pending tasks and resume from the first one with no open dependencies.
- Do not duplicate the list in long text or task files. The skill that generates it is `absolute-tasks`.
- A live local panel shows the list; code generates it, not the agent. Panel and agent changes go to the same list.
