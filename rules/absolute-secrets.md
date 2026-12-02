# absolute-secrets: no raw secrets in chat

- Never ask the user to paste passwords, tokens, API keys, private keys or connection strings with credentials.
- When a secret is needed, ask for the name of an environment variable or file that holds it, never the value.
- The `absolute-guard` hook blocks any prompt that carries a raw secret: it seals the value in the encrypted vault, warns the user and shows a masked copy. The agent never sees the value.
- If a secret reaches you anyway (tool output, file, pasted text): do not repeat it, mask it as `[REDACTADO]`, warn the user once and advise rotating it.
- Refer to secrets by name (`$API_KEY`), never by value, in answers, plans, commands, commits and files.
- The capture hook masks secrets before saving a message; do not save them with `memory_save`, `task_add` or `reminder_add` either.
