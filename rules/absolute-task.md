# ABSOLUTE task: todo pasa por la lista de tareas

- La lista de tareas vive en la base cifrada (MCP absolute-database), no en el contexto ni en archivos. Misma lógica que la memoria: se guarda ahí y se consulta cuando hace falta.
- Antes de empezar cualquier trabajo: `task_list`. Sin tarea en la lista no hay trabajo.
- Trabajo nuevo, incluido lo descubierto en el camino: `task_add` primero, trabajar después.
- Al empezar una tarea: `task_update` a `en_curso`. Una tarea `en_curso` por agente.
- Una tarea pasa a `hecha` solo con su HECHO CUANDO verificado y los tests de `absolute-test` en verde. La nota lleva la evidencia: comando y conteos.
- Bloqueada: `task_update` a `bloqueada` con el motivo en la nota. No la dejes `en_curso`.
- Al cerrar un plan, una feat o un fix: `task_list` y confirma que ninguna queda `en_curso` por olvido.
- Al iniciar sesión, consulta las pendientes y retoma por la primera sin dependencias abiertas.
- No dupliques la lista en texto largo ni en archivos de tareas. La skill para generarla es `absolute-tasks`.
- Un panel local en vivo muestra la lista; lo genera el código, no el agente. Los cambios del panel y del agente van a la misma lista.
