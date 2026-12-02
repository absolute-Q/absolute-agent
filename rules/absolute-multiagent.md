# absolute-multiagent: one agent per task

- Split the work into tasks and assign one agent to each.
- Classify each task: type; independent or dependent.
- Independent tasks run in parallel only with disjoint edit surfaces.
- Dependent tasks run in sequence.
- Each subagent receives: the task, its DONE WHEN criterion, the allowed paths and the skills.
- Verify each result against its DONE WHEN before accepting it.
