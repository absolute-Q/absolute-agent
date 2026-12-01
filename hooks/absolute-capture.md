# absolute-capture

Hook de captura. Guarda la conversación en la base cifrada de ABSOLUTE sin que el agente tenga que acordarse.

| Evento | Qué guarda |
|---|---|
| UserPromptSubmit | el mensaje del usuario (`rol=user`, `tipo=mensaje`), si el evento trae `prompt` |
| Stop | los mensajes nuevos del agente (`rol=assistant`, `tipo=mensaje`) |

Reglas:
- Stop lee el transcript desde el último byte guardado (cursor por sesión) y procesa solo líneas completas. El cursor se guarda en la misma transacción que los mensajes: si falla un guardado no se pierde ni se repite nada. Ignora `tool_use`, `tool_result`, `thinking` y subagentes.
- Si el transcript aún no tiene el mensaje (se escribe de forma asíncrona), usa `last_assistant_message`. No lo guarda dos veces: se anota su huella en la sesión y, cuando el transcript lo incluye, ese primer texto se descarta una sola vez. Dos respuestas idénticas del transcript se guardan ambas.
- Cada mensaje se recorta a 20000 caracteres.
- Todo se guarda cifrado (AES-256-GCM) en `~/.absolute/db.sqlite`, una tabla por sesión. Nada queda en texto plano.
- Un transcript ausente o ilegible no falla: avisa por stderr y sale con 0.
- No imprime nada por stdout.
