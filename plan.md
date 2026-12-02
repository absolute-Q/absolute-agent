# absolute-agent: plan

Repositorio: https://github.com/absolute-Q/absolute-agent.git
Brief original: `plan.brief.md`

Configuración completa para CLIs de agentes de terminal (Claude Code, Codex, ...): skills, hooks y reglas. Entrega herramientas preestablecidas para el trabajo habitual (fixes, features, PRs).

## Tarea

Generar estos archivos, en este orden, antes que cualquier otro:

1. `goal.md`: completo cuando enuncia el objetivo, qué se busca y cada punto de [Núcleo](#núcleo) como criterio verificable.
2. `README.md`: completo cuando un usuario nuevo instala siguiendo solo este archivo, con el comando único y el flujo guiado de [Instalación](#instalación).
3. `rules.md`: completo cuando cada punto de [Núcleo](#núcleo) es una regla accionable para el agente, con la regla de cifrado primera.
4. `plan.md`: este documento.

Cada archivo remite a este plan para el Núcleo y no lo copia.

## Núcleo

- Simplificar comandos, tareas, skills y reglas del CLI.
- Ofrecer funciones que hoy los agentes de terminal no tienen. Lista concreta en `goal.md`.
- Mantener un ecosistema limpio: solo la configuración de ABSOLUTE (absolute-agent).
- Organizar con un `.md` más una carpeta por cada tipo de elemento.
- Esencia ABSOLUTE, en skills, hooks, agents y rules: todo resumido y comprimido, cifrado, con memoria constante, con formato estricto y continuo, y de uso sencillo.
- Cifrar antes de actuar: todo dato del usuario, chat, input y output del agente, y todo dato que el agente manipule, se cifra antes de leerse, escribirse o enviarse, y permanece privado y cifrado de forma constante.

## Instalación

- Un `git clone` del repositorio y un instalador propio en `setup/` instalan todo. El instalador es guiado con flechas y Enter, sencillo y personalizable, al estilo de la instalación de skills.sh.
- Lenguaje: Node, sin dependencias ni paso de compilación. Entrada: `setup/install.mjs`. Menús: CLI destino, categorías (`agents`, `rules`, `skills`, `hooks`, `mcp`), límite de contexto (100000, 150000, 200000, 300000; solo Claude Code), minutos entre recordatorios (15, 30, 60), eliminar configuración externa existente (siempre con copia de seguridad previa), confirmación y `--dry-run`.
- Solo `agents`, `rules` y `skills` (los `.md`) se copian a `~/.claude/<categoría>`. Los scripts de `hooks/`, `mcp/` y `lib/` se ejecutan desde el clon por ruta absoluta: el clon no se mueve ni se borra.
- `hooks`: se fusiona `hooks/hooks.json` (con `{{ROOT}}`, reemplazado por la ruta del clon) en `settings.json` (Claude Code) o `hooks.json` (Codex). Los `.md` sueltos en `hooks/` no los carga ningún CLI.
- `mcp`: Claude Code, `claude mcp add --scope user absolute-database -- node <clon>/mcp/absolute-database.mjs` (ya registrado cuenta como éxito; un fallo se informa y sigue). Codex: instrucción manual (MCP en `config.toml` sin verificar).
- Límite y recordatorios: `settings.json` env (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, `ABSOLUTE_REMINDER_MINUTES`) y `<ABSOLUTE_HOME o ~/.absolute>/config.json` `{contextLimit, reminderMinutes}`, de respaldo para los hooks.
- Codex: `agents/` pide TOML y `rules/` pide `.rules` (Starlark), no `.md`; la ruta de skills no está confirmada. Adaptación por CLI: por definir.
- Personalización más profunda: por definir.

## Estructura final

```
absolute-agent/
├─ absolute.md                  entrada: el único .md raíz
├─ README.md · goal.md · rules.md · plan.md · plan.brief.md
├─ rules/ (10)   caveman · output · hash · memory · workflow · multiagent · role · map · test · task
├─ skills/ (12)  goal · plan · architecture · feat · fix · review · pr · ultracode · analytics · testing · tasks · translate
├─ agents/ (6)   architect · fullstack · writer · devops · pentester · analist
├─ hooks/ (5)    compact · resume · initializing · graph · capture  (+ hooks.json)
├─ mcp/          absolute-database (.md + .mjs, 9 tools)
├─ web/          panel de tareas local (lo levanta el hook de inicio)
├─ lib/          crypto · store (SQLite + cifrado) · tasks · config
├─ setup/        install.mjs
└─ tests/
```

Movimientos desde hoy:
- `skills/absolute-workflow` y `skills/absolute-multiagent` pasan a `rules/`.
- `skills/absolute-graph` pasa a `hooks/absolute-graph`.
- Nuevos: `rules/absolute-map`, `rules/absolute-role`, `rules/absolute-test`, `rules/absolute-task`, `skills/absolute-testing`, `skills/absolute-tasks`, `hooks/absolute-capture`, `mcp/absolute-database.mjs`, `web/`, `lib/`.

## Diseño: memoria, resume y compact

```
UserPromptSubmit · Stop ─▶ hook capture ─▶ lib/store ─▶ ~/.absolute/db.sqlite
PostCompact ─▶ hook compact ───────────────────────────┘   una tabla por sesión,
SessionStart ─▶ hook resume ◀── última sesión ─────────┘   filas cifradas (AES-256-GCM)
agente ◀─▶ MCP absolute-database ◀─▶ lib/store             buscar · recordatorios
cron (CronCreate, lo crea el agente al iniciar) ─▶ "minirecordatorios y resumen" ─▶ MCP
env.CLAUDE_CODE_AUTO_COMPACT_WINDOW (settings.json, límite elegido en la instalación) ─▶ Claude Code compacta ─▶ PreCompact · PostCompact
```

Decisiones:
- **D1. Los scripts corren desde el clon.** Los hooks y el MCP se invocan por ruta absoluta al clon (`{{ROOT}}`), no se copian. Los `.md` de agents, rules y skills sí se copian. Costo: mover o borrar el clon rompe los hooks. Ganancia: `git pull` actualiza todo y los imports relativos funcionan.
- **D2. Una tabla por sesión.** Columnas: id, ts, rol, tipo (mensaje, recordatorio, resumen), contenido cifrado. La búsqueda descifra en memoria: no hay búsqueda SQL sobre datos cifrados.
- **D3. El límite de contexto lo aplica `env.CLAUDE_CODE_AUTO_COMPACT_WINDOW`.** Ningún hook ni agente puede ejecutar `/compact`. El instalador pregunta el límite y lo escribe en `env` de `settings.json` (variable documentada). La clave `autoCompactWindow` de `settings.json` no se confirmó y no se usa. `PreCompact` y `PostCompact` hacen el resto.
- **D4. Los crons son por sesión.** Los crea el agente al iniciar (lo pide `absolute-initializing`), disparan solo con el agente inactivo y los recurrentes expiran a los 30 días. Ningún hook puede crearlos.
- **D5. Claude Code primero.** Codex (MCP en `config.toml`, hooks en `hooks.json`, agents en TOML) queda sin verificar.
- **D6. Captura por hooks, consulta por MCP.** Guardar no depende de que el modelo se acuerde. El agente consulta la base solo cuando la necesita.

Lista de tareas (misma lógica que el contexto):
- La lista vive en la base cifrada: filas `task` solo de anexado (gana la fila más nueva por id), con las herramientas MCP `task_add`, `task_update` y `task_list`. Estados: pendiente, en_curso, hecha, bloqueada.
- Panel en vivo en localhost: lo levanta el hook de inicio, que muestra el enlace. Acceso por token, solo localhost y comprobación del encabezado Host. Lo genera el código, no el agente; cambios del panel y del agente van a la misma lista.
- `resume` inyecta las tareas pendientes al retomar. La skill `absolute-tasks` genera la lista tras aprobar el plan y la rule `absolute-task` obliga a pasar todo por ella.

## Goal de implementación

```
GOAL
OBJ: implementar el diseño y ordenar todos los archivos de absolute-agent
ALCANCE: rules/, skills/, agents/, hooks/, mcp/, web/, lib/, setup/, tests/, docs raíz
FUERA: ~/.claude y ~/.absolute reales durante las pruebas (solo carpetas temporales)
HECHO CUANDO:
- T1: la estructura coincide con "Estructura final" (find) y no quedan archivos vacíos que no sean intencionales
- T2: las 10 reglas tienen contenido en formato ABSOLUTE
- T3: las 11 skills y los 5 agentes tienen frontmatter válido y contenido
- T4: lib/store guarda y lee filas cifradas por sesión; test de ida y vuelta, manipulación y una tabla por sesión
- T5: el MCP (9 tools) responde initialize, tools/list y tools/call por stdio; test end to end
- T6: capture, compact, resume y graph usan lib/store; sin archivo .enc suelto; tests verdes
- T7: el instalador pregunta el límite de contexto, escribe env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, registra el MCP y los hooks por {{ROOT}}; probado en home temporal
- T8: absolute-initializing instruye crear el cron de recordatorios con el intervalo elegido
- T9: node --test tests/ en verde y revisión independiente sin bloqueantes abiertos
SKILLS: absolute-plan, absolute-feat, absolute-review
AGENTES: absolute-architect, absolute-fullstack
INTENSIDAD: ultracode
```

Orden: T1, T2 y T3 son independientes entre sí. T4 precede a T5, T6 y T7. T8 va después de T7. T9 cierra.

Pendientes que bloquean afirmar "funciona":
- Nada de esto corrió en una sesión real de Claude Code.
- El campo `transcript_path` y su formato para capturar conversaciones: por verificar con un hook de prueba.
- Que `env` de `settings.json` llegue a los hooks: por verificar.
- Retención de la base de datos y límite de tamaño: por definir.

## Verificación v1

Verificado de verdad (carpetas temporales, ejecutor y `claude` simulados; nada toca `~/.claude`, `~/.claude.json` ni `~/.absolute`):
- `node --test tests/` cubre crypto, store, tasks, config, los cinco hooks, el MCP (9 tools por stdio), el panel, el instalador y el diagnóstico.
- `setup/doctor.mjs` sobre una instalación hecha por el instalador real en un home temporal: hooks registrados con rutas existentes, límite de contexto, archivos copiados, handshake del MCP (9 tools en menos de 5 s) y panel en 127.0.0.1. Casos que fallan, probados: clon movido, hook ausente, JSON ilegible, clave 0644, clave ausente con base presente, clave incorrecta, `config.json` inválido, MCP registrado sin conectar. Casos que avisan: sin memoria, sin límite en `env`, sin binario `claude` o con el runner fallando. MCP ausente de la lista con el binario funcionando es FALLA.

Verificado con clientes reales (`HOME` y `ABSOLUTE_HOME` temporales, tu `~/.claude.json` intacto):
- Instalador en un terminal real (pty): flujo completo; deja 5 agents, 10 rules, 11 skills, hooks de los 5 eventos y `env` con el límite y los minutos.
- `claude mcp list` (cliente real de Claude Code): `absolute-database ✔ Connected`.
- `setup/doctor.mjs` sobre esa instalación: 18 OK, 1 aviso (sin memoria todavía), 0 fallas.
- `claude -p` con los hooks instalados: el modelo recibió el prompt `ABSOLUTE INIT`, el enlace del panel y el mapa del repo (`inferido: Node ESM`) por `additionalContext`; el hook de captura guardó el prompt y la respuesta leyendo el transcript real; el mapa quedó en la base cifrada.
- Panel real: una tarea agregada, leída por HTTP, completada con POST y vista después; sin token responde 403; la página no contiene `innerHTML`.
- Suite: 195 de 195.

Sin verificar: sesión interactiva larga con compactación real; Codex (hooks.json, MCP en `config.toml`, agents en TOML).
