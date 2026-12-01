# Brief original

Al iniciar por primera vez una session, se genera una base de datos en local que va guardando toda las conversaciones con el cli/agente.

Cada vez que se inicie una session nueva, se crea como una tabla nueva en esa DATABASE.

Crear una MCP que se instale junto a todo, y que se active con la instalacion. Esta MCP sirve para que el agente se comunique con su base de datos de memoria cuando lo necesite. De esta manera, no tiene que guardar contexto constantemente en su memoria y permitimos al compact correr mas seguido y optimizar tokens.

# absolute-database

Servidor MCP stdio (JSON-RPC 2.0 por líneas, sin dependencias). El agente consulta su memoria cifrada bajo demanda; no la mantiene en contexto.

## Herramientas

El agente las ve como `mcp__absolute-database__<nombre>`.

| Nombre | Argumentos | Efecto |
|---|---|---|
| memory_save | content, kind? (message, summary, map), session? | Guarda un registro cifrado. |
| memory_search | query, limit? (10, máx 50), session? | Busca texto; sin session, en todas las sesiones del proyecto. |
| memory_recent | limit? (10, máx 50), kind?, session? | Últimos registros de una sesión, en orden cronológico. |
| memory_sessions | limit? (10) | Sesiones del proyecto, la más reciente primero. |
| reminder_add | content | Guarda un recordatorio (kind reminder). |
| reminder_list | limit? (10) | Recordatorios más recientes del proyecto. |
| task_add | title, flow? (plan, feat, review, fix, pr), agent?, depends? (ids), done_when? | Añade una tarea `pendiente`; devuelve su línea. |
| task_update | id, status (pendiente, en_curso, hecha, bloqueada), note? | Cambia el estado de una tarea; devuelve su línea. |
| task_list | status?, limit? (100, máx 200) | Sin `status`: todas las tareas abiertas (pendiente, en_curso, bloqueada) por id y después las 10 `hecha` más recientes. Con `status`: las `limit` más recientes de ese estado, por id. `limit` acota el total. |

Salida: un texto, una línea por registro: `<ISO ts> <kind> <role>: <contenido, máx 500 caracteres>`. Tareas: `T1 [en_curso] [feat] [agente] título | depende: T0 | nota` (agente y nota `-` si faltan; nota máx 200 caracteres). Sin datos: `sin memoria`. Fallo: resultado con `isError: true`.

Sesión por defecto: la última del proyecto (`CLAUDE_PROJECT_DIR`, si no `cwd`). Si no existe y se escribe, se crea `mcp-<fecha ISO>`.

## Registro

`claude mcp add --scope user absolute-database -- node <ruta del clon>/mcp/absolute-database.mjs`

Lo ejecuta `setup/install.mjs`. El script se ejecuta desde el clon; no se copia.

## Datos y cifrado

- Ubicación: `<ABSOLUTE_HOME o ~/.absolute>/db.sqlite`; una tabla por sesión.
- Contenido siempre cifrado (AES-256-GCM); clave local en el mismo directorio, modo 0600.
- Metadatos en claro: id de sesión, hash del cwd, fecha, kind, role.

## Límites

- La búsqueda descifra en memoria; no hay SQL sobre texto cifrado.
- Recorrido completo: puede ser lento con memorias muy grandes.
- Las lecturas no crean la base; sin base, `sin memoria`.
- `content` se corta a 20000 caracteres con la marca `[…truncado]`. En tareas: `title` 500, `done_when` 1000, `agent` 100, `note` 2000 caracteres; `depends` sin repetidos y máx 50 ids. `note` nula o ausente conserva la nota actual.
- Escrituras de tareas (`task_add`, `task_update`) son transaccionales: procesos paralelos no repiten ids ni pierden estados.
- Si falta la clave pero existe la base, nada se crea ni se lee: error que nombra la clave ausente. Una fila que no se descifra se omite; si fallan todas (clave equivocada) se informa el error.
- Una línea de entrada de más de 1 MB recibe un error -32700 y se descarta; el servidor sigue.
- Solo se ejecutan las herramientas propias; cualquier otro nombre da `herramienta desconocida`.
