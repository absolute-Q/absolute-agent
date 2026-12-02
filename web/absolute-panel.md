# absolute-panel

Local task panel. Draws the project's active task list live and lets you complete pending ones. Code generates it (`web/absolute-panel.mjs`); the agent creates no page.

## Usage
- The link is delivered by the init hook (`absolute-initializing`): it starts or reuses the panel and adds the link to the prompt (PANEL section) and to `systemMessage`.
- The agent shows the link to the user in its first reply. Format: `http://127.0.0.1:<port>/?t=<token>`.
- One panel per project (cwd). Sessions of the same project reuse the live panel.
- Tasks are saved with `task_add` / `task_update` (absolute-database MCP); the panel reads them from the same database and refreshes every 1.5 s.
- Buttons per task: In progress, Done, Blocked, Reopen (if done). Each change is a new row (append-only), same as `task_update`.

## Security
- Listens only on `127.0.0.1`. Port chosen by the OS (or `ABSOLUTE_PANEL_PORT`).
- Random token (24 bytes hex) per start. Everything except `GET /health` requires it: query `t` for the page, header `x-absolute-token` for the API. Constant-time comparison.
- `Host` must be `127.0.0.1:<port>` or `localhost:<port>` (DNS rebinding defense); otherwise 403.
- `POST`: `Content-Type: application/json`, body <= 4 KB, `Origin` absent or equal to its own. No CORS headers.
- Responses: `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'` with a per-response nonce for script and style, `connect-src 'self'`.
- Task text is painted with `textContent`, never `innerHTML`. The page contains no data: it arrives only as JSON.
- The token is not logged anywhere.
- The token travels in the link URL (`?t=<token>`), by design: the agent must show it to the user. So it also stays in the session transcript and the browser history. The panel listens only on `127.0.0.1`, so only processes on this machine that know the token can reach it.
- Rotate the token: stop the panel (delete `<ABSOLUTE_HOME>/panel/<hash>.json` and kill the `pid` it holds). The next session start creates a panel with a new token.
- State: `<ABSOLUTE_HOME>/panel/<cwd-hash>.json` (0600, folder 0700): `{pid, port, token, cwd, started}`. Deleted on exit.

## Endpoints
- `GET /?t=<token>`: page.
- `GET /api/tasks`: `{project, tasks, summary, version}`. `version` is a short hash of the tasks; the client does not repaint if it is unchanged.
- `POST /api/tasks/<id>`: body `{status, note?}`; uses `updateTask`. `status` must be text; `note` text, `null` or absent (`null` and absent keep the current note); any other type is 400. Error: 400 `{error}`.
- `GET /health`: `{ok:true}`. No token.
- Everything else: 404.

## Idle exit
- With no authenticated request (valid token) for 2 h the server shuts itself down and deletes its state. An open tab (polls every 1.5 s with the token) keeps it alive; `/health` and rejected requests (403) do not count.

## Configuration
- `panel` in `<ABSOLUTE_HOME>/config.json`: boolean, default `true`. With `false` the hook does not start the panel and the prompt says "Panel unavailable".
- Process environment: `ABSOLUTE_HOME`, `ABSOLUTE_PANEL_CWD`, `ABSOLUTE_PANEL_TOKEN`, `ABSOLUTE_PANEL_PORT`.

## Limits
- Content is shown decrypted on localhost while the panel runs; any local process with the token can read it.
- Simultaneous starts in the same project: a cross-process lock (`<ABSOLUTE_HOME>/panel/<hash>.lock`, exclusive creation) lets only one launch the panel; the rest wait (bounded) and reuse the state. A lock older than 15 s or with a dead process is considered stale and deleted. A panel that starts and finds another alive for its cwd exits at once.
- The task list is fully decrypted on each poll (every 1.5 s). Fine with hundreds of tasks; in heavier projects close the tab when not in use.
- No dependencies; requires Node with `node:sqlite`.
