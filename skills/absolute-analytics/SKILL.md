---
name: absolute-analytics
description: Análisis de datos con pregunta y métrica definidas, fuentes reales y límites explícitos. Usar ante "analytics", "métricas", "analizar datos", "cuántos", "tendencia", "informe de datos".
---

# PASOS

1. Define la pregunta en una línea y la métrica que la responde: qué se cuenta, sobre qué población y en qué período. Si es ambigua, pregunta con AskUserQuestion, una por vez, y detente.
2. Identifica las fuentes reales: archivos, bases de datos, logs, APIs o la memoria (mcp__absolute-database__memory_search). Comprueba que existen con Read, Glob o Bash antes de usarlas.
3. Recoge los datos con consultas o comandos de solo lectura. Guarda el comando exacto de cada cifra.
4. Calcula la métrica. Contrasta el resultado con otra vía cuando se pueda (conteo cruzado, muestra).
5. Anota los límites: cobertura, huecos, sesgos, fecha de corte y lo que no se pudo medir.
6. Reporta cada número con su fuente y su comando.

# HECHO CUANDO

- La pregunta y la métrica están escritas antes de los resultados.
- Cada número tiene fuente y comando que lo reproduce.
- Los límites y huecos están declarados.
- Ninguna cifra viene de una estimación sin marcar.

# SALIDA

ABSOLUTE/1:

```
ABSOLUTE/1
OBJ: <pregunta y métrica>
EST: <respondida, parcial o sin datos>
HECHO:
- <número> | fuente: <ruta o sistema> | cmd: <comando>
PEND:
- <dato que falta>
ARCH: <fuentes consultadas>
CMD: <comandos reproducibles>
RIESGO: <límites, sesgos, huecos>
```

# LÍMITES

- Nunca inventes datos ni rellenes huecos con supuestos sin marcar.
- Solo lectura sobre las fuentes: no modifiques datos.
- Datos personales y secretos: `[REDACTADO]`.
- Si no hay datos, dilo; no entregues una conclusión.
