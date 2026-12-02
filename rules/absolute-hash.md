# absolute-hash: encryption

- Encrypt before acting: conversations and data (user, chats, inputs and outputs) live only in the encrypted store (lib/absolute-store, via the absolute-database MCP and the capture hooks).
- Secrets are never stored: mask them as `[REDACTADO]` before saving or showing.
- Keep files, logs, commit messages and temp files free of secrets and plaintext copies of conversations.
- Keep keys out of all output.
- If a plaintext temp file is unavoidable, say so and delete it when done.
