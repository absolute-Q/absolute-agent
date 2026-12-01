# absolute-panel

Panel local de tareas. Dibuja en vivo la lista de tareas activa del proyecto y permite completar las pendientes. Lo genera código (`web/absolute-panel.mjs`); el agente no crea ninguna página.

## Uso
- El enlace lo entrega el hook de inicio (`absolute-initializing`): lo levanta o reutiliza, lo añade al prompt (sección PANEL) y a `systemMessage`.
- El agente muestra el enlace al usuario en su primera respuesta. Formato: `http://127.0.0.1:<puerto>/?t=<token>`.
- Un panel por proyecto (cwd). Las sesiones del mismo proyecto reutilizan el panel vivo.
- Las tareas se guardan con `task_add` / `task_update` (MCP absolute-database); el panel las lee de la misma base y se refresca cada 1,5 s.
- Botones por tarea: En curso, Hecha, Bloqueada, Reabrir (si está hecha). Cada cambio es una fila nueva (append-only), igual que `task_update`.

## Seguridad
- Escucha solo en `127.0.0.1`. Puerto elegido por el SO (o `ABSOLUTE_PANEL_PORT`).
- Token aleatorio (24 bytes hex) por arranque. Todo salvo `GET /health` lo exige: query `t` para la página, cabecera `x-absolute-token` para la API. Comparación en tiempo constante.
- `Host` debe ser `127.0.0.1:<puerto>` o `localhost:<puerto>` (defensa contra DNS rebinding); si no, 403.
- `POST`: `Content-Type: application/json`, cuerpo <= 4 KB, `Origin` ausente o igual al propio. Sin cabeceras CORS.
- Respuestas: `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'` con nonce por respuesta para script y style, `connect-src 'self'`.
- El texto de las tareas se pinta con `textContent`, nunca con `innerHTML`. La página no contiene datos: solo llegan por JSON.
- El token no se registra en ningún log.
- El token viaja en la URL del enlace (`?t=<token>`), por diseño: el agente debe mostrarlo al usuario. Por eso queda también en la transcripción de la sesión y en el historial del navegador. El panel solo escucha en `127.0.0.1`, así que solo lo alcanzan procesos de esta máquina que conozcan el token.
- Rotar el token: detener el panel (borrar `<ABSOLUTE_HOME>/panel/<hash>.json` y matar el `pid` que contiene). El siguiente inicio de sesión crea un panel con token nuevo.
- Estado: `<ABSOLUTE_HOME>/panel/<hash-cwd>.json` (0600, carpeta 0700): `{pid, port, token, cwd, started}`. Se borra al salir.

## Endpoints
- `GET /?t=<token>`: página.
- `GET /api/tasks`: `{project, tasks, summary, version}`. `version` es un hash corto de las tareas; el cliente no repinta si no cambia.
- `POST /api/tasks/<id>`: cuerpo `{status, note?}`; usa `updateTask`. `status` debe ser texto; `note` texto, `null` o ausente (`null` y ausente conservan la nota actual); cualquier otro tipo es 400. Error: 400 `{error}`.
- `GET /health`: `{ok:true}`. Sin token.
- Todo lo demás: 404.

## Salida por inactividad
- Sin ninguna petición autenticada (token válido) durante 2 h el servidor se cierra solo y borra su estado. Una pestaña abierta (sondea cada 1,5 s con el token) lo mantiene vivo; `/health` y las peticiones rechazadas (403) no cuentan.

## Configuración
- `panel` en `<ABSOLUTE_HOME>/config.json`: booleano, por defecto `true`. Con `false` el hook no levanta el panel y el prompt dice "Panel no disponible".
- Entorno del proceso: `ABSOLUTE_HOME`, `ABSOLUTE_PANEL_CWD`, `ABSOLUTE_PANEL_TOKEN`, `ABSOLUTE_PANEL_PORT`.

## Límites
- El contenido se muestra descifrado en localhost mientras el panel corre; cualquier proceso local con el token puede leerlo.
- Arranques simultáneos en el mismo proyecto: un candado entre procesos (`<ABSOLUTE_HOME>/panel/<hash>.lock`, creación exclusiva) hace que solo uno lance el panel; el resto espera (acotado) y reutiliza el estado. Un candado de más de 15 s o con el proceso muerto se considera caducado y se borra. Un panel que arranca y encuentra otro vivo para su cwd sale al instante.
- La lista de tareas se descifra completa en cada sondeo (cada 1,5 s). Con cientos de tareas es aceptable; en proyectos más pesados conviene cerrar la pestaña cuando no se use.
- Sin dependencias; requiere Node con `node:sqlite`.
