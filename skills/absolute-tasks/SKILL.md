---
name: absolute-tasks
description: Generar la lista de tareas de un GOAL o plan y guardarla en la base de datos. Úsala al aprobar un plan, al recibir trabajo nuevo o cuando falte una lista; palabras clave: tareas, lista de tareas, backlog, todo.
---

# PASOS

1. Parte del GOAL confirmado o del plan aprobado (`absolute-plan`). Consulta lo ya guardado con `task_list` para no duplicar.
2. Descompón en tareas pequeñas y verificables. Cada una resuelve una unidad completa: comportamiento, test y documentación.
3. Para cada tarea define:
   - título: verbo y objeto, una línea
   - flujo: plan, feat, review, fix o pr
   - agente: según `absolute-role`
   - depende: ids de tareas previas o `-`
   - HECHO CUANDO: criterio verificable
4. Ordena: independientes primero, dependientes después. Las independientes pueden ir en paralelo con superficies de edición disjuntas.
5. Guarda cada tarea con `task_add` (herramienta MCP absolute-database). Las tareas arrancan en `pendiente`.
6. Muestra la lista en ABSOLUTE/1 y espera la aprobación antes de ejecutar.
7. Tras cada feat o fix de la lista, `absolute-testing` y luego `task_update`.

# HECHO CUANDO

- Todas las tareas del GOAL están guardadas, sin duplicados.
- Cada tarea tiene flujo, agente, dependencias y criterio verificable.
- `task_list` devuelve todas las tareas abiertas y las 10 hechas más recientes, por id (tope 100, máximo 200 con `limit`); las hechas antiguas no salen.

# SALIDA

```
ABSOLUTE/1
OBJ: <objetivo del GOAL>
EST: <n tareas guardadas, m pendientes>
HECHO: -
PEND:
- T<n> [agente] [flujo] título | depende: T<m>|-
ARCH: -
CMD: task_list
RIESGO: <supuestos, tareas sin criterio claro>
```

# LÍMITES

- La lista vive en la base de datos, no en un archivo ni en texto largo. El panel local la muestra; lo genera el código.
- Sin tareas vagas: sin criterio verificable no se guarda.
- Estados válidos: `pendiente`, `en_curso`, `hecha`, `bloqueada`.
