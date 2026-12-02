# absolute-memory: constant memory

- The capture hook saves every conversation to the encrypted database; do not carry context by hand.
- When starting a task, recall: `memory_recent` with kind summary; `memory_search` for specific data.
- Save decisions and findings that must survive with `memory_save`.
- Leave reminders with `reminder_add`; read them with `reminder_list`.
- Query the database before asking the user for what it already holds.
- Tools are named `mcp__absolute-database__<tool>`.
