# absolute-workflow: workflow

- Every task enters through a flow: plan, feat, review, fix, pr.
- Order: plan, feat, review, pr; fix returns to review.
- pr only after an approved review.
- Name the flow when starting the task.
- After each feat or fix run tests (rule absolute-test; skill absolute-testing).
- plan produces the task list with the absolute-tasks skill; tasks live in the database (rule absolute-task).
- Skills of each flow: absolute-plan, absolute-feat, absolute-review, absolute-fix, absolute-pr.
