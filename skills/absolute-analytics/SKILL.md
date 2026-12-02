---
name: absolute-analytics
description: Data analysis with a defined question and metric, real sources and explicit limits. Use on "analytics", "metrics", "analyze data", "how many", "trend", "data report" ("métricas", "analizar datos", "cuántos", "tendencia", "informe de datos").
---

# STEPS

1. Define the question in one line and the metric that answers it: what is counted, over which population and in which period. If ambiguous, ask with AskUserQuestion, one at a time, and stop.
2. Identify the real sources: files, databases, logs, APIs or memory (mcp__absolute-database__memory_search). Check they exist with Read, Glob or Bash before using them.
3. Collect the data with read-only queries or commands. Keep the exact command for each figure.
4. Compute the metric. Cross-check the result another way when possible (cross count, sample).
5. Note the limits: coverage, gaps, biases, cutoff date and what could not be measured.
6. Report each number with its source and its command.

# DONE WHEN

- The question and the metric are written before the results.
- Each number has a source and a command that reproduces it.
- Limits and gaps are declared.
- No figure comes from an unmarked estimate.

# OUTPUT

ABSOLUTE/1:

```
ABSOLUTE/1
OBJ: <question and metric>
STATUS: <answered, partial or no data>
DONE:
- <number> | source: <path or system> | cmd: <command>
PENDING:
- <missing data>
ARCH: <sources consulted>
CMD: <reproducible commands>
RISK: <limits, biases, gaps>
```

# LIMITS

- Never invent data or fill gaps with unmarked assumptions.
- Read-only on the sources: do not modify data.
- Personal data and secrets: `[REDACTADO]`.
- If there is no data, say so; do not deliver a conclusion.
