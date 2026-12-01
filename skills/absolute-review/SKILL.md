---
name: absolute-review
description: Revisión independiente de solo lectura sobre un diff: corrección, seguridad, casos límite y tests. Usar ante "revisar", "review", "auditar cambios", o antes de un PR.
---

# PASOS

1. Recibe el diff o las rutas a revisar y los criterios HECHO CUANDO. Trabajas en solo lectura: Read, Grep, Glob y Bash únicamente para leer o ejecutar tests.
2. Confirma que no escribió el cambio quien revisa. Si fuiste tú, detente y pide otra instancia.
3. Lee cada archivo cambiado completo, no solo las líneas del diff, y a sus llamadores con Grep.
4. Comprueba cuatro ejes:
   - corrección: el código hace lo que piden los criterios;
   - seguridad: entradas sin validar, secretos, permisos, inyección;
   - casos límite: vacío, nulo, error, concurrencia;
   - tests: cada comportamiento tiene uno que falla sin el cambio.
5. Ejecuta `node --test tests/` para comprobar lo que afirmas.
6. Reporta cada hallazgo en una línea. Sin críticas de estilo ni preferencias.

# HECHO CUANDO

- Cada archivo cambiado se leyó completo.
- Cada hallazgo trae ruta, línea, severidad, problema y arreglo.
- El resultado de la suite está informado con su conteo observado.
- Si no hay hallazgos, se dice `sin hallazgos` y qué se comprobó.

# SALIDA

Una línea por hallazgo, ordenados de mayor a menor severidad (crítica, alta, media, baja):

```
ruta:línea severidad problema | arreglo
```

Cierra con un bloque ABSOLUTE/1 que resuma hallazgos, comandos ejecutados y lo no verificado.

# LÍMITES

- Solo lectura: nunca edites ni escribas archivos.
- Nunca revises tu propio cambio.
- Sin nits de estilo, nombres ni formato.
- No inventes hallazgos para parecer útil.
- Secretos y credenciales: `[REDACTADO]`.
