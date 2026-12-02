# Original brief

On the first start of a session, a local database is generated that stores all conversations with the CLI/agent.

Each time a new session starts, a new table is created in that DATABASE.

Create an MCP installed along with everything else and activated by the installation. This MCP lets the agent talk to its memory database when it needs to. That way it does not have to keep context in memory constantly, and compact can run more often and optimize tokens.

# absolute-database

stdio MCP server (JSON-RPC 2.0 by lines, no dependencies). The agent queries its encrypted memory on demand; it does not keep it in context.

## Tools

The agent sees them as `mcp__absolute-database__<name>`.

| Name | Arguments | Effect |
|---|---|---|
| memory_save | content, kind? (message, summary, map), session? | Saves an encrypted record. |
| memory_search | query, limit? (10, max 50), session? | Searches text; without session, across all project sessions. |
| memory_recent | limit? (10, max 50), kind?, session? | Latest records of a session, in chronological order. |
| memory_sessions | limit? (10) | Project sessions, most recent first. |
| reminder_add | content | Saves a reminder (kind reminder). |
| reminder_list | limit? (10) | Most recent project reminders. |
| task_add | title, flow? (plan, feat, review, fix, pr), agent?, depends? (ids), done_when? | Adds a `pending` task; returns its line. |
| task_update | id, status (pending, in_progress, done, blocked), note? | Changes a task's status; returns its line. Legacy Spanish statuses (pendiente, en_curso, hecha, bloqueada) are accepted as input. |
| task_list | status?, limit? (100, max 200) | Without `status`: all open tasks (pending, in_progress, blocked) by id, then the 10 most recent `done`. With `status`: the `limit` most recent of that status, by id. `limit` bounds the total. |

Output: one text, one line per record: `<ISO ts> <kind> <role>: <content, max 500 chars>`. Tasks: `T1 [in_progress] [feat] [agent] title | depends: T0 | note` (agent and note `-` if missing; note max 200 chars). No data: `no memory`. Failure: result with `isError: true`.

Default session: the project's latest (`CLAUDE_PROJECT_DIR`, else `cwd`). If none exists and a write happens, `mcp-<ISO date>` is created.

## Registration

`claude mcp add --scope user absolute-database -- node <clone path>/mcp/absolute-database.mjs`

`setup/install.mjs` runs it. The script runs from the clone; it is not copied.

## Data and encryption

- Location: `<ABSOLUTE_HOME or ~/.absolute>/db.sqlite`; one table per session.
- Content always encrypted (AES-256-GCM); local key in the same directory, mode 0600.
- Plaintext metadata: session id, cwd hash, date, kind, role.

## Limits

- Search decrypts in memory; there is no SQL over encrypted text.
- Full scan: can be slow with very large memories.
- Reads do not create the database; without a database, `no memory`.
- `content` is cut to 20000 chars with the mark `[…truncated]`. For tasks: `title` 500, `done_when` 1000, `agent` 100, `note` 2000 chars; `depends` without repeats and max 50 ids. A null or absent `note` keeps the current note.
- Task writes (`task_add`, `task_update`) are transactional: parallel processes do not repeat ids or lose statuses.
- Task rows are append-only and never rewritten; legacy Spanish statuses are normalized on read.
- If the key is missing but the database exists, nothing is created or read: an error naming the missing key. A row that fails to decrypt is skipped; if all fail (wrong key) the error is reported.
- An input line over 1 MB gets a -32700 error and is discarded; the server keeps running.
- Only its own tools run; any other name gives `unknown tool`.
