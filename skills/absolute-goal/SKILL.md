---
name: absolute-goal
description: Convierte una petición en un bloque GOAL con criterios verificables y lo confirma con el usuario. Usar al inicio de una tarea, o ante "objetivo", "goal", "qué hay que lograr", "definir alcance".
---

# PASOS

1. Lee la petición del usuario y el mapa del repo (rule absolute-map). No recorras archivo por archivo.
2. Infiere cada campo que la petición ya responde. Pregunta solo lo que falta, con AskUserQuestion, UNA pregunta por vez, y detente a esperar.
3. Escribe el bloque exacto:

```
GOAL
OBJ: <objetivo, una línea>
ALCANCE: <rutas o repos incluidos>
FUERA: <lo que NO se toca>
HECHO CUANDO:
- <criterio verificable>
SKILLS: <lista separada por coma>
AGENTES: <lista separada por coma>
INTENSIDAD: <normal | ultracode>
```

4. HECHO CUANDO: un criterio por línea. Cada uno se comprueba con un comando, un test o una lectura. Si el usuario responde algo vago, reformúlalo como algo comprobable y pide confirmación.
5. SKILLS y AGENTES salen de la tabla de `absolute-initializing` según el tipo (feat, fix, review, pr, plan, architecture, analytics). Si el tema mezcla tipos, usa la unión.
6. Muestra el bloque y pide confirmación con AskUserQuestion: Confirmar / Ajustar. Si elige Ajustar, corrige y vuelve a pedirla.

# HECHO CUANDO

- El bloque tiene la línea GOAL y los 7 campos (OBJ, ALCANCE, FUERA, HECHO CUANDO, SKILLS, AGENTES, INTENSIDAD), en orden.
- Cada criterio de HECHO CUANDO nombra un comando, un test o una ruta que lo comprueba.
- ALCANCE y FUERA no se solapan.
- El usuario confirmó el bloque.

# SALIDA

Solo el bloque GOAL, sin preámbulo ni cierre. Sin GOAL confirmado no hay plan ni despacho.

# LÍMITES

- No escribas código ni edites archivos.
- No inventes respuestas del usuario ni criterios que él no aceptó.
- Una pregunta por vez; los subagentes no pueden preguntar: devuelven `NECESITA: <pregunta>`.
- Secretos y credenciales: `[REDACTADO]`.
