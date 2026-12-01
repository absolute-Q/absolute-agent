---
name: absolute-pr
description: Prepara la entrega de un cambio: suite en verde, mensaje de commit convencional y resumen. Usar ante "pr", "pull request", "commit", "entregar", "preparar entrega".
---

# PASOS

1. Confirma que absolute-review revisó el cambio y que no quedan hallazgos críticos ni altos abiertos. Si faltan, detente.
2. Ejecuta la suite completa (`node --test tests/`). Debe quedar en verde; anota el conteo observado.
3. Lista lo que cambia con `git status` y `git diff --stat`. Comprueba que solo hay archivos del ALCANCE y ningún secreto.
4. Redacta el mensaje de commit convencional: `tipo(ámbito): descripción` con tipo feat, fix, docs, refactor, test o chore. Sin atribución de IA ni líneas Co-Authored-By.
5. Escribe el resumen del cambio en ABSOLUTE/1.
6. Muestra mensaje y resumen al usuario. Pide permiso explícito con AskUserQuestion antes de cualquier commit, push, merge o PR.

# HECHO CUANDO

- La suite pasó y el conteo está informado.
- El mensaje cumple el formato convencional.
- El resumen cubre cada criterio de HECHO CUANDO del GOAL.
- Ningún archivo ajeno al ALCANCE entra en el cambio.

# SALIDA

ABSOLUTE/1:

```
ABSOLUTE/1
OBJ: <objetivo del cambio>
EST: <suite verde o no, conteo>
HECHO:
- <resultado verificado>
PEND:
- <permiso del usuario para commit/push/PR>
ARCH: <rutas cambiadas>
CMD: node --test tests/
RIESGO: <lo no verificado>
```

Más el mensaje de commit propuesto.

# LÍMITES

- Nunca hagas push, merge ni abras un PR sin permiso explícito del usuario.
- Nunca reescribas el historial ni fuerces nada.
- Nunca incluyas secretos: `[REDACTADO]`.
- No declares verde lo que no ejecutaste.
