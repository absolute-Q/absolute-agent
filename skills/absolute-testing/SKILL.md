---
name: absolute-testing
description: Write tests. Use after each individual feat or fix, when creating or changing behavior, when fixing a bug (regression test) or when tests are missing; keywords: test, tests, coverage, regression, TDD ("cobertura", "regresión").
---

# STEPS

1. Identify the behavior and its public interface (command, exported function, endpoint). Test through it, not through internals.
2. Write one test per requested rule. Name it after the rule, not the function.
3. Observe RED: run the test and confirm it fails for the right reason before implementing.
4. Assert every observable effect of the rule: output, exit code, persisted data, error messages.
5. Cover the cases the rule itself names, plus edge and error: empty, null, wrong type, duplicate, limit, tampered input.
6. For each existing command or option you touched, add a test proving its previous behavior. Add no other cases.
7. Isolate: temp folder, explicit `ABSOLUTE_HOME` or `home`, no network, no uncontrolled clock or randomness. Never the real configuration.
8. Observe GREEN with the minimal implementation. Run the focused test and then the full suite, after each individual feat or fix.
9. Check the test bites: deliberately break the code under test and confirm it fails. Restore.

# DONE WHEN

- Each requested rule has its test and each test failed before the implementation.
- Tests pass and do not depend on order or on the user's environment.
- The full suite is green after this unit, with observed counts.
- No temp or test files are left inside the repo.

# OUTPUT

```
ABSOLUTE/1
OBJ: <behavior the tests cover>
STATUS: <green | red>, <passed>/<total>
DONE:
- <test: rule it proves>
PENDING: -
ARCH: <test files>
CMD: <runner command> -> <passed>/<total>
RISK: <what is not covered or not run>
```

# LIMITS

- No tests that always pass or that repeat the implementation.
- No mocks of what can really run.
- If there is no runner, declare it in RISK and propose the minimum.
