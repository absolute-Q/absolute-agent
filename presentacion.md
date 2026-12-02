# ABSOLUTE

Configuración completa para CLIs de agentes de terminal (Claude Code primero; Codex sin verificar): skills, hooks, reglas, agentes y un MCP de memoria. Herramientas preestablecidas para el trabajo habitual: fixes, features y PRs.

Esencia: todo resumido y comprimido, cifrado, con memoria constante, formato estricto y continuo, y uso sencillo.

## Qué ofrece

- **Memoria cifrada:** cada conversación se guarda en una base SQLite cifrada (AES-256-GCM sobre gzip, una tabla por sesión). La captura la hacen los hooks; la consulta, el MCP `absolute-database`.
- **Lista de tareas y panel local:** las tareas viven en la base cifrada y un panel en localhost las muestra en vivo.
- **Inicio guiado:** una entrevista arma el GOAL (objetivo, alcance, skills, agentes, modelo, effort, subagentes, ultracode) y `absolute-architect` genera el plan.
- **Flujo único:** plan, feat, review, fix, pr. Los tests corren tras cada unidad.
- **Compact con formato ABSOLUTE/1** y mapa del repo al iniciar.
- **Recordatorios periódicos.**
- **Guardia de secretos:** un hook bloquea los mensajes con datos sensibles en crudo (claves, tokens, contraseñas), los cifra en una bóveda local y te avisa con una copia enmascarada para reenviar.
- **6 agentes, 12 skills y 11 reglas**, más el manual de uso y esta presentación en PDF: `docs/absolute-flow.pdf`, `docs/presentacion.pdf`.

## Reglas del agente

1. **Cifrar antes de actuar.** Todo dato del usuario, chat, input y output se cifra antes de leerse, escribirse o enviarse, y permanece privado y cifrado. La clave es un archivo con modo 0600 en `ABSOLUTE_HOME`.
2. **Aplicar la esencia ABSOLUTE.** Skills, hooks, agentes y reglas van resumidos y comprimidos, en formato ABSOLUTE/1.
3. **Simplificar.** Cada tarea, con el menor número de comandos, skills y reglas.
4. **Mantener el ecosistema limpio.** Solo la configuración de absolute-agent. Si lo eliges, el instalador desactiva los plugins y quita los MCP ajenos de Claude Code, con copia de seguridad previa.
5. **Respetar la estructura.** Un `absolute.md` en la raíz y una carpeta por tipo: `agents/`, `hooks/`, `lib/`, `mcp/`, `rules/`, `setup/`, `skills/`, `tests/`, `web/`.
6. **Testear siempre.** Tests tras cada feat o fix, antes de pasar a la siguiente unidad.
7. **Todo pasa por la lista de tareas.** El trabajo se registra y se consulta en la base cifrada, no en el contexto.
8. **No mandar secretos en crudo.** Ningún dato sensible viaja en el chat sin cifrar: el hook `absolute-guard` lo bloquea, lo cifra y avisa antes de que el agente lo vea.

## Verificación

Verificado de verdad (carpetas temporales, ejecutor y `claude` simulados; nada toca `~/.claude`, `~/.claude.json` ni `~/.absolute`):
- `node --test tests/` cubre crypto, store, tasks, config, los seis hooks, el MCP (9 tools por stdio), el panel, el instalador y el diagnóstico.
- `setup/doctor.mjs` sobre una instalación hecha por el instalador real en un home temporal: hooks registrados con rutas existentes, límite de contexto, archivos copiados, handshake del MCP (9 tools en menos de 5 s) y panel en 127.0.0.1. Casos que fallan, probados: clon movido, hook ausente, JSON ilegible, clave 0644, clave ausente con base presente, clave incorrecta, `config.json` inválido, MCP registrado sin conectar. Casos que avisan: sin memoria, sin límite en `env`, sin binario `claude` o con el runner fallando. MCP ausente de la lista con el binario funcionando es FALLA.

Verificado con clientes reales en v1.1.0, antes de la guardia de secretos (`HOME` y `ABSOLUTE_HOME` temporales, tu `~/.claude.json` intacto):
- Instalador en un terminal real (pty): flujo completo; deja 6 agents, 10 rules, 12 skills, hooks de los 5 eventos y `env` con el límite y los minutos.
- `claude mcp list` (cliente real de Claude Code): `absolute-database ✔ Connected`.
- `setup/doctor.mjs` sobre esa instalación: 18 OK, 1 aviso (sin memoria todavía), 0 fallas.
- `claude -p` con los hooks instalados: el modelo recibió el prompt `ABSOLUTE INIT`, el enlace del panel y el mapa del repo (`inferido: Node ESM`) por `additionalContext`; el hook de captura guardó el prompt y la respuesta leyendo el transcript real; el mapa quedó en la base cifrada.
- Panel real: una tarea agregada, leída por HTTP, completada con POST y vista después; sin token responde 403; la página no contiene `innerHTML`.
- Suite actual, con la guardia de secretos, el tema negro del panel y el instalador limpio: 230 de 230.

Sin verificar: sesión interactiva larga con compactación real; Codex (hooks.json, MCP en `config.toml`, agents en TOML).

## Instalación

Pasos y opciones en el [README](README.md). Requiere Node 22.5 o superior y no tiene dependencias.

## Licencia

MIT. Ver [LICENSE](LICENSE).
