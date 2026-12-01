# Objetivo

Configuración completa para CLIs de agentes de terminal (Claude Code, Codex, ...): skills, hooks y reglas. Un ecosistema para desarrollar con agentes, con herramientas preestablecidas para el trabajo habitual (fixes, features, PRs).

Fuente del Núcleo: [plan.md](plan.md#núcleo). Este archivo lo vuelve verificable.

## Criterios verificables

- **Simplificación:** cada tarea habitual (fix, feature, PR) se ejecuta con un único comando del CLI.
- **Funciones nuevas:** cada función que los agentes de terminal no tienen hoy existe y se comprueba:
  - memoria cifrada en base de datos (captura por hooks, consulta por MCP)
  - lista de tareas en la base y panel de tareas local en vivo (enlace al iniciar la sesión)
  - inicio guiado con `absolute-architect` (GOAL, plan y aprobación)
  - compact con formato ABSOLUTE/1
  - mapa del repo
  - recordatorios periódicos
- **Ecosistema limpio:** la instalación deja solo la configuración de absolute-agent; no deja archivos de otras configuraciones.
- **Estructura:** un `.md` en la raíz y una carpeta por tipo de elemento (`agents/`, `hooks/`, `lib/`, `mcp/`, `rules/`, `setup/`, `skills/`, `tests/`, `web/`).
- **Cifrado:** ningún dato del usuario, chat, input u output del agente se lee, escribe o envía sin cifrar. Detalle en [rules.md](rules.md).
- **Instalación:** un comando instala todo y abre un flujo guiado y personalizado. Detalle en [README.md](README.md).
