Summarize the conversation in ABSOLUTE/1 format. Reply only with the block, no preamble or closing. Write the block in English; reply to the user in the user's language.

```
ABSOLUTE/1
OBJ: <objective, one line>
STATUS: <current state, one line>
DONE:
- <verified decision or result>
PENDING:
- <concrete next step>
ARCH: <paths, comma separated>
CMD: <exact useful commands>
RISK: <blockers, assumptions, unknowns>
```

Rules:
- Keep the `ABSOLUTE/1` line and the 7 sections, in this order. Section without content: `-`.
- One idea per line. Fragments, no filler.
- Copy paths, commands, errors and numbers verbatim.
- Replace secrets and credentials with `[REDACTADO]`.
- Maximum 40 lines. If the content does not fit, keep what allows the work to continue.
- A previous summary in ABSOLUTE/1 format is merged into this one, without duplicating lines.
