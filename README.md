# absolute-agent

```text
                                            #  ##
                                      ################
                                   ####  ############.###
                                 ####  ####################
                               ####   #########        #######
                             ####    #########            ###
     ########   ############################
  #####    ##############################
 ###        ##############################
###          ############################
 ##          ##############################
 ###       ####    ###           ####    #########
  ###   #####       ####          ####       ############
      ####            ###           ###
    ####               ##          ####
  ####                ###         ###
                    ###         ####
                    ##

        ###  ####   ####  ###  #     #   # ##### #####
       #   # #   # #     #   # #     #   #   #   #
       ##### ####   ###  #   # #     #   #   #   ####
       #   # #   #     # #   # #     #   #   #   #
       #   # ####  ####   ###  #####  ###    #   #####
```

Configuración completa para CLIs de agentes de terminal (Claude Code, Codex, ...): skills, hooks y reglas. Parte del ecosistema ABSOLUTE.

- Objetivo y criterios: [goal.md](goal.md)
- Reglas del agente: [rules.md](rules.md)
- Plan: [plan.md](plan.md)

## Instalación

Clona el repositorio y ejecuta el instalador:

```sh
git clone https://github.com/absolute-Q/absolute-agent.git
cd absolute-agent && node setup/install.mjs
```

Requiere Node (sin dependencias). El instalador es guiado: eliges con flechas y Enter. Pasos:

1. CLI destino: Claude Code o Codex.
2. Categorías: `agents`, `rules`, `skills`, `hooks`, `mcp`.
3. Límite de contexto para compactar (solo Claude Code): 150000 (por defecto), 100000, 200000 o 300000 tokens.
4. Minutos entre recordatorios (si eliges `hooks` o `mcp`): 30 (por defecto), 15 o 60.
5. Pregunta: ¿eliminar la configuración externa existente de las categorías copiadas?
6. Confirmación.

Qué hace cada categoría:

- `agents`, `rules`, `skills`: se copian a `~/.claude/<categoría>/` (o `~/.codex/`). Sin eliminar, no sobrescribe archivos existentes.
- `hooks`: no se copia. Fusiona `hooks/hooks.json` en `settings.json` (Claude Code) o `hooks.json` (Codex), sustituyendo `{{ROOT}}` por la ruta de este clon. Los hooks se ejecutan desde el clon: no lo muevas ni lo borres.
- `mcp`: no se copia. En Claude Code registra el servidor `absolute-database` con `claude mcp add --scope user absolute-database -- node <clon>/mcp/absolute-database.mjs`; si ya existía, lo da por bueno, y si falla, lo informa y sigue. En Codex imprime la instrucción para registrarlo a mano.
- Límite y recordatorios: en Claude Code se guardan en `settings.json` (`env`: `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, `ABSOLUTE_REMINDER_MINUTES`) y, en ambos CLIs, en `~/.absolute/config.json` (`ABSOLUTE_HOME` cambia la carpeta), que los hooks leen si el entorno no llega.

Antes de cambiar nada, el instalador copia lo que va a tocar a `~/.claude/absolute-backup-<fecha>/` (o `~/.codex/`; `~/.claude.json` también si registra el MCP). Si el JSON existente no se puede leer, aborta sin cambios. Si eliges eliminar, borra el contenido actual de las categorías copiadas y, con `hooks`, los hooks declarados en el archivo del CLI. `--dry-run` lista lo que copiaría, registraría y configuraría, sin hacerlo.

Para confirmar el MCP: `claude mcp list`.

Contenido en inglés: reglas, skills, agentes y prompts de los hooks están en inglés para que el agente no traduzca en cada lectura; el agente sigue respondiéndote en tu idioma. Sin eliminar, el instalador no sobrescribe archivos existentes: si ya instalaste una versión anterior (en español), elige "Sí, eliminarla" para reemplazar las copias de `agents`, `rules` y `skills`. Las tareas guardadas con estados en español (`pendiente`, `en_curso`, `hecha`, `bloqueada`) se siguen leyendo: se muestran como `pending`, `in_progress`, `done` y `blocked`.

## Requisitos

Node 22.5 o superior (usa `node:sqlite`; verificado en Node 26.8). Sin dependencias.

## Cómo se usa

1. **Abre `claude` en tu proyecto** y escribe tu primer mensaje (aunque sea un saludo). Un hook no puede iniciar un turno del modelo por sí solo en una sesión interactiva; para que la entrevista arranque sin escribir nada, abre la sesión con un mensaje inicial: `claude "hola"`. Al abrir verás un aviso con el enlace al panel y a la guía en PDF (`docs/absolute-flow.pdf`: el flujo de uso de todo el ecosistema). ABSOLUTE INIT entrevista de a una pregunta: tema, tipo de trabajo, alcance, skills, agentes, modelo, effort, cuántos subagentes y si usar ultracode, y criterio de terminado. Si ya dijiste qué quieres, infiere las respuestas y solo confirma. Con `saltar` arma un GOAL mínimo (modelo heredado, effort por defecto, 3 subagentes, sin ultracode). El modelo y el effort de la sesión principal los cambias tú con `/model` y `/effort`; lo que respondes configura los subagentes y el modo ultracode.
2. **Confirma el GOAL** (`Confirmar` o `Ajustar`). `absolute-architect` genera el plan en formato ABSOLUTE/1 con tareas `T1`, `T2`... Nada se ejecuta hasta que apruebes el plan.
3. **Mira el panel.** El enlace con token aparece en la primera respuesta: ahí se dibuja la lista de tareas y puedes marcarlas En curso, Hecha o Bloqueada.
4. **Trabaja por flujos:** plan, feat, test, review, fix, pr. Los tests corren después de cada feat o fix, y no hay PR sin suite en verde.
5. **La memoria es automática.** Los hooks guardan cada conversación cifrada; pregúntale al agente cosas como "¿qué decidimos sobre X?" y consulta la base con `memory_search`. Al superar el límite de contexto elegido en la instalación, Claude Code compacta con el formato ABSOLUTE/1 y la próxima sesión retoma el resumen y las tareas pendientes.

### Skills

Se invocan con `/nombre` o las usa el agente solo según su descripción.

| Skill | Para qué |
|---|---|
| `/absolute-goal` | Convertir una petición en un GOAL con criterios verificables |
| `/absolute-plan` | Plan ABSOLUTE/1 con tareas numeradas, vía `absolute-architect` |
| `/absolute-tasks` | Generar la lista de tareas y guardarla en la base |
| `/absolute-architecture` | Diseñar antes de construir: componentes, flujo, tradeoffs |
| `/absolute-feat` | Construir una función nueva, con test primero |
| `/absolute-testing` | Escribir tests (RED, GREEN, comprobar que el test muerde) |
| `/absolute-fix` | Reproducir, hallar la causa raíz y corregir una vez |
| `/absolute-review` | Revisión independiente de solo lectura de un diff |
| `/absolute-pr` | Preparar la entrega: suite en verde y commit convencional |
| `/absolute-ultracode` | Modo intensivo: un agente por unidad en paralelo y verificación adversarial |
| `/absolute-analytics` | Análisis de datos con fuentes reales y límites explícitos |
| `/absolute-translate` | Traducir una sola vez los archivos estáticos (reglas, skills, agentes, hooks) a inglés, para que el agente no traduzca en cada lectura |

### Agentes

`absolute-architect` dirige y planifica, y asigna cada tarea a `absolute-fullstack` (feat, fix y review sin seguridad), `absolute-writer` (documentación, `.md` y traducciones), `absolute-devops` (pr y entrega), `absolute-pentester` (seguridad, solo lectura) o `absolute-analist` (analytics, solo lectura). Para que el architect sea la sesión principal: `claude --agent absolute-architect`.

### Reglas siempre activas

Resumido (`caveman`), formato ABSOLUTE/1 (`output`), cifrado (`hash`), memoria (`memory`), flujos (`workflow`), un agente por tarea (`multiagent`, `role`), mapa del repo antes de leer archivos (`map`), tests siempre (`test`) y todo por la lista de tareas (`task`).

### Herramientas de la base (MCP `absolute-database`)

`memory_save`, `memory_search`, `memory_recent`, `memory_sessions`, `reminder_add`, `reminder_list`, `task_add`, `task_update` y `task_list`. El agente las usa solo; no hace falta llamarlas a mano.

## Inicio de sesión

Al abrir una sesión nueva (`startup` o `clear`), el hook `absolute-initializing` inyecta el prompt de ABSOLUTE INIT. Se activa con tu primer mensaje: pregunta de qué trata la sesión, qué skills usar y el criterio de terminado, arma el GOAL y se lo pasa a `absolute-architect`, que genera el plan. Nada se ejecuta hasta que apruebes el plan.

Para que el architect sea la sesión principal: `claude --agent absolute-architect`.

## Panel de tareas

Al iniciar la sesión, el hook levanta un panel local y muestra su enlace con un token (solo localhost). El panel dibuja la lista de tareas de la base cifrada, generada por código, no por el agente. Las tareas pendientes se pueden completar ahí; los cambios del panel y del agente van a la misma lista.

## Diagnóstico

```sh
node setup/doctor.mjs [--cli claude|codex] [--home <dir>] [--json]
```

Imprime una línea por comprobación: `OK`, `AVISO` o `FALLA`. Sale con código 0 si ninguna falla (los avisos no cuentan) y con 1 si alguna falla; 2 si los argumentos son inválidos. Con `--json` imprime `{checks: [{name, status, detail}], ok}`. `--home` cambia la carpeta base que contiene `.claude` o `.codex`; `ABSOLUTE_HOME` cambia la carpeta de datos.

Qué comprueba:

- Node 22.5 o superior y `node:sqlite`.
- Carpeta de datos escribible; clave con permisos 600 y 32 bytes; la base abre y descifra una fila (aviso si aún no hay memoria; falla si la base existe y falta la clave o no descifra).
- `config.json` válido.
- `settings.json` (o `hooks.json` en Codex) legible, con los hooks de `PreCompact`, `PostCompact`, `SessionStart` (resume, initializing, graph), `UserPromptSubmit` y `Stop` (capture), y cada script de esos comandos existente en disco (detecta un clon movido o borrado).
- `CLAUDE_CODE_AUTO_COMPACT_WINDOW` presente y >= 100000 (aviso si falta; falla si es menor).
- Agents, rules y skills copiados en `~/.claude` (aviso si no hay ninguno).
- MCP (solo Claude Code): `claude mcp list` debe mostrar `absolute-database` conectado (aviso si no existe el binario `claude` o falla al ejecutarse; falla si no aparece o aparece sin conectar).
- Handshake del servidor MCP: `initialize` y `tools/list` devuelven 9 herramientas en menos de 5 s.
- Panel: se enlaza a 127.0.0.1 en un puerto libre y responde `/health`, en una carpeta temporal.

No escribe fuera de la carpeta de datos y de carpetas temporales.

## Límites conocidos de v1

- Los hooks y el MCP tienen pruebas unitarias y se probaron con clientes reales donde se indica en `plan.md` (sección "Verificación v1"); no se ejerció una sesión interactiva larga con compactación real.
- Codex no está verificado: `hooks.json`, registro del MCP y agentes en TOML son soporte sin comprobar.
- El panel pone el token en la URL (solo localhost): quien vea la URL o el historial del navegador tiene acceso al panel de ese proyecto.
- La clave de cifrado vive en un archivo 600 junto a los datos (`~/.absolute/key`); no usa el llavero del sistema operativo.
- La búsqueda descifra en memoria todas las filas del alcance: no hay índice sobre datos cifrados.
- Requiere Node 22.5 o superior.

## Licencia

MIT. Ver [LICENSE](LICENSE).

Repositorio: https://github.com/absolute-Q/absolute-agent.git
