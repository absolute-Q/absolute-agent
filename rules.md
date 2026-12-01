# Reglas

Fuente del Núcleo: [plan.md](plan.md#núcleo).

1. **Cifrar antes de actuar.** Cifra todo dato del usuario, chat, input y output, y todo dato que manipules, antes de leerlo, escribirlo o enviarlo. Mantenlo privado y cifrado de forma constante. Algoritmo: AES-256-GCM sobre gzip. Clave: archivo con modo 0600 en `ABSOLUTE_HOME`. El dato se cifra en el momento de guardarlo (los hooks reciben el texto en claro del CLI).
2. **Aplicar la esencia ABSOLUTE.** Todo lo que generes en skills, hooks, agents y rules va resumido y comprimido, con formato estricto y continuo, memoria constante y uso sencillo. El formato de resumen vigente es ABSOLUTE/1, definido en `hooks/absolute-compact.md`.
3. **Simplificar.** Resuelve cada tarea con el menor número de comandos, skills y reglas posible.
4. **Mantener el ecosistema limpio.** Usa solo la configuración de absolute-agent.
5. **Respetar la estructura.** Un `absolute.md` en la raíz y cada elemento en su carpeta:
   - `agents/<nombre>.md`
   - `hooks/<nombre>.md` más su script, y `hooks/hooks.json` como manifiesto
   - `rules/<nombre>.md`
   - `skills/<nombre>/SKILL.md`
   - `mcp/` para el servidor de la base, `web/` para el panel de tareas y `lib/` para cifrado, almacén, tareas y configuración
   - `setup/` para el instalador y `tests/` para los tests
6. **Testear siempre.** Corre los tests tras cada feat o fix individual, antes de seguir con la siguiente unidad. Ver `rules/absolute-test.md`.
7. **Todo pasa por la lista de tareas.** El trabajo se registra y se consulta en la lista de la base cifrada, no en el contexto. Ver `rules/absolute-task.md`.
