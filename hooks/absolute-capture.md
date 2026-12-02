# absolute-capture

Capture hook. Stores the conversation in the encrypted ABSOLUTE database so the agent does not have to remember to.

| Event | What it stores |
|---|---|
| UserPromptSubmit | the user message (`role=user`, `kind=message`), if the event carries `prompt` |
| Stop | the new agent messages (`role=assistant`, `kind=message`) |

Rules:
- Stop reads the transcript from the last stored byte (cursor per session) and processes only complete lines. The cursor is saved in the same transaction as the messages: if a save fails nothing is lost or repeated. It ignores `tool_use`, `tool_result`, `thinking` and subagents.
- If the transcript does not have the message yet (it is written asynchronously), it uses `last_assistant_message`. It does not store it twice: its fingerprint is recorded in the session and, when the transcript includes it, that first text is dropped once. Two identical replies in the transcript are both stored.
- Each message is clipped to 20000 characters.
- Prompts and replies are masked with `redact` (`lib/absolute-secrets.mjs`) before they are clipped and stored: a secret becomes `[REDACTADO]`, so no secret reaches the memory.
- Everything is stored encrypted (AES-256-GCM) in `~/.absolute/db.sqlite`, one table per session. Nothing stays in plain text.
- A missing or unreadable transcript does not fail: it warns on stderr and exits 0.
- It prints nothing on stdout.
