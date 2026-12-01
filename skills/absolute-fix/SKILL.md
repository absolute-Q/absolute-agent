---
name: absolute-fix
description: Corrige un fallo: reproducir primero, hallar la causa raíz y arreglarla una vez en el código compartido. Usar ante "bug", "error", "falla", "arreglar", "no funciona", "regresión".
---

# PASOS

1. Reproduce el fallo antes de tocar nada: un test que falla o un comando que lo muestra. Guarda la salida exacta. Si no reproduce, informa y detente.
2. Busca la causa raíz con Read y Grep. Distingue el síntoma de la causa. No parchees el síntoma.
3. Antes de editar, busca con Grep todos los llamadores de la función que vas a tocar.
4. Arregla la causa una sola vez, en el código compartido, no en cada llamador.
5. Añade un test de regresión que falla sin el arreglo y pasa con él. Confirma ambos resultados.
6. Vuelve a ejecutar la suite completa (`node --test tests/`) y compara con la salida del paso 1.
7. Ejecuta la skill `absolute-testing` y registra el resultado con `task_update` (rule absolute-task).
8. Pasa el cambio a absolute-review. No te revises a ti mismo.

# HECHO CUANDO

- El fallo original ya no se reproduce con el mismo test o comando.
- El test de regresión falla sin el arreglo y pasa con él.
- La suite completa pasa; se informan los conteos observados.
- Todos los llamadores quedaron comprobados.

# SALIDA

ABSOLUTE/1 con la causa y la evidencia:

```
ABSOLUTE/1
OBJ: <fallo corregido>
EST: <hecho | parcial | bloqueado>
HECHO:
- CAUSA: <ruta:línea y motivo>
- ARREGLO: <qué cambió, una vez>
- REGRESIÓN: <test que lo fija>
PEND: -
ARCH: <rutas tocadas>
CMD: node --test tests/
RIESGO: <llamadores o casos no verificados>
```

# LÍMITES

- Sin reproducción no hay arreglo.
- Cambia solo lo necesario para la causa. Nada de refactors ni mejoras aparte.
- Si el arreglo cambia el comportamiento de otros llamadores, dilo en RIESGO.
- No declares un resultado que no ejecutaste.
- Secretos y credenciales: `[REDACTADO]`.
