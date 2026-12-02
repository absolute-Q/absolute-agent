# ABSOLUTE test: always run tests

- Tests run after EACH individual feat or fix, before moving to the next unit. They are not saved up for the end.
- Order per unit: feat or fix, then focused test, then full suite. Green, and only then is the unit done.
- Shared code changed: always the full suite.
- Runner: the project's (`package.json`, `Makefile`, `pyproject.toml`). In this repo: `node --test tests/`.
- With a runnable test and a clear expected result, observe RED before implementing and GREEN after.
- Report what was observed: command and passed and failed counts. Never say "passes" without having run it.
- A failing test is fixed at the cause. Changing the test to make it pass is valid only if the test was wrong, and you say why.
- If it cannot run (no runner, broken environment), say so in RISK and do not declare the unit verified.
- Tests use temp folders and never the user's real configuration (`~/.claude`, `~/.absolute`).
- Without a green suite there is no `absolute-review` or `absolute-pr`. The skill for writing tests is `absolute-testing`.
