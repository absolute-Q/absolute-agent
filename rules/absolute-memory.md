# absolute-memory: memoria constante

- El hook de captura guarda cada conversación en la base cifrada; no arrastres contexto a mano.
- Al empezar una tarea, recupera: `memory_recent` con kind summary; `memory_search` para datos concretos.
- Guarda con `memory_save` las decisiones y hallazgos que deben sobrevivir.
- Deja recordatorios con `reminder_add`; consúltalos con `reminder_list`.
- Consulta la base antes de pedir al usuario lo que ya contiene.
- Las herramientas se llaman `mcp__absolute-database__<tool>`.
