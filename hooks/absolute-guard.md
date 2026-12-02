# absolute-guard

Guard hook. Stops raw secrets from reaching the chat: it warns the user and seals the secret before anything else.

| Event | What it does |
|---|---|
| UserPromptSubmit | scans `prompt`; if it finds a secret it blocks the prompt (`decision: block`) and shows the reason to the user |

Rules:
- Detects private keys, GitHub, AWS, Slack and API keys, Bearer tokens, JWTs, passwords inside URLs and assignments such as `PASSWORD=...` or `"apiKey": "..."`. Placeholders (`<...>`, `${...}`, `process.env...`, `[REDACTADO]`) and values shorter than 8 characters or with only letters are ignored.
- Before blocking, each secret is sealed (AES-256-GCM) in the `vault` table of `~/.absolute/db.sqlite`. The vault is separate from sessions: memory search and listings never reach it.
- The block reason lists the secret types, the vault ids and a copy of the prompt with `[REDACTADO]` in place of each value, so the user can resend it. It never repeats a secret.
- If the vault cannot be written it still blocks (fail closed) and says nothing was saved.
- A blocked prompt never reaches the model. The capture hook also masks prompts and replies before storing them.
- Clean prompts pass with no output and create nothing.
