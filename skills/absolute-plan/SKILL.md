---
name: absolute-plan
description: Genera el plan ABSOLUTE/1 con tareas numeradas a partir de un GOAL confirmado, delegando en absolute-architect. Usar ante "plan", "planificar", "repartir tareas", "dividir el trabajo".
---

# PASOS

1. Exige un GOAL confirmado. Si falta, usa absolute-goal primero.
2. Invoca al agente absolute-architect con la herramienta Agent. Pásale el bloque GOAL literal, sin resumir ni reformular. Si ya eres el architect, no te invoques: planifica.
3. El architect lee el mapa del repo, descompone en tareas y asigna un agente y una skill a cada una (rules absolute-role y absolute-multiagent).
4. Cada tarea va en PEND como `T<n> [agente] [skill] descripción | depende: T<m>|-`. Las independientes con superficies de edición disjuntas pueden ir en paralelo.
5. Si devuelve `NECESITA: <pregunta>`: pregúntala al usuario con AskUserQuestion, añade la respuesta al GOAL y vuelve a invocar.
6. Muestra el plan y espera la aprobación del usuario. No ejecutes nada antes.
7. Con el plan aprobado, genera la lista de tareas con la skill `absolute-tasks` (se guarda en la base, no en el contexto).
8. Despacha las tareas de PEND con la herramienta Agent y verifica cada resultado contra HECHO CUANDO.

# HECHO CUANDO

- El plan empieza con `ABSOLUTE/1` y trae las 7 secciones en orden.
- Cada tarea en PEND tiene id T<n>, agente, skill y dependencia.
- Cada criterio de HECHO CUANDO queda cubierto por al menos una tarea.
- El usuario aprobó el plan.

# SALIDA

ABSOLUTE/1, máximo 40 líneas:

```
ABSOLUTE/1
OBJ: ...
EST: ...
HECHO:
- ...
PEND:
- T1 [agente] [skill] descripción | depende: -
ARCH: ...
CMD: ...
RIESGO: ...
```

# LÍMITES

- El plan no escribe código ni edita archivos.
- Solo agentes y skills listados en el GOAL; si falta uno, anótalo en RIESGO.
- No marques hecho lo que ningún agente verificó.
- Secretos y credenciales: `[REDACTADO]`.
