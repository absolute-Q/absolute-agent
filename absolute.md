# ABSOLUTE

Configuración para CLIs de agentes de terminal (Claude Code primero). Esencia: todo resumido y comprimido, cifrado, memoria constante, formato estricto y continuo, uso sencillo.

- Cifrado: AES-256-GCM sobre gzip; la memoria y la lista de tareas viven en una base cifrada por sesión.
- Formato: planes, resúmenes y traspasos en ABSOLUTE/1 (7 secciones fijas).
- Flujo: GOAL, plan, tareas en la base, feat o fix, test, review, pr.

## Índice

- `rules/` (10): caveman, output, hash, memory, workflow, multiagent, role, map, test, task.
- `skills/` (11): goal, plan, architecture, feat, fix, review, pr, ultracode, analytics, testing, tasks.
- `agents/` (5): architect, fullstack, devops, pentester, analist.
- `hooks/` (5 + `hooks.json`): compact, resume, initializing, graph, capture.
- `mcp/`: `absolute-database`, 9 tools: memory_save, memory_search, memory_recent, memory_sessions, reminder_add, reminder_list, task_add, task_update, task_list.
- `web/`: panel de tareas local; lo levanta el hook de inicio y lo genera el código, no el agente.
- `lib/`: absolute-crypto, absolute-store, absolute-tasks, absolute-config.
- `setup/`: `install.mjs`, instalador guiado.
- `tests/`: `node --test tests/`.
- Docs: `README.md`, `goal.md`, `rules.md`, `plan.md`, `plan.brief.md`.

## Cómo se usa

1. Clona e instala: `node setup/install.mjs` (Node 22.5 o superior, sin dependencias).
2. Abre una sesión: tu primer mensaje activa INIT y el hook muestra el enlace del panel de tareas.
3. INIT arma el GOAL contigo y se lo pasa a `absolute-architect`.
4. Aprueba el plan: `absolute-tasks` lo guarda como tareas en la base.
5. Cada tarea pasa por feat o fix, test y review; el panel las muestra y permite completar las pendientes.
