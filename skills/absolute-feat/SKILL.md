---
name: absolute-feat
description: Construye una función nueva con test primero, en cortes pequeños. Usar ante "implementar", "agregar", "nueva función", "feature", "construir".
---

# PASOS

1. Lee la tarea, sus criterios HECHO CUANDO y las rutas permitidas. No toques nada fuera de ellas.
2. Busca con Grep y Glob los helpers y patrones existentes. Reutilízalos; no reimplementes lo que ya existe.
3. Divide el trabajo en cortes pequeños, cada uno con un comportamiento observable.
4. Por cada corte:
   - RED: escribe un test que falle y ejecútalo (`node --test tests/<archivo>`). Confirma que falla por la razón esperada.
   - GREEN: escribe el código mínimo que lo pasa. Ejecútalo.
   - REFACTOR: limpia sin cambiar comportamiento. Ejecútalo otra vez.
5. Cada comando, opción o mensaje nuevo actualiza su ayuda y su documentación.
6. Al terminar, ejecuta el test enfocado y la suite completa (`node --test tests/`).
7. Ejecuta la skill `absolute-testing` y registra el resultado con `task_update` (rule absolute-task).
8. Pasa el cambio a absolute-review. No te revises a ti mismo.

# HECHO CUANDO

- Cada comportamiento pedido tiene un test que vio fallar y luego pasar.
- El test enfocado y la suite completa pasan; se informan los conteos observados.
- Ningún archivo fuera de las rutas permitidas cambió.
- La ayuda y los docs cubren lo nuevo.

# SALIDA

ABSOLUTE/1 con lo observado:

```
ABSOLUTE/1
OBJ: <función construida>
EST: <hecho | parcial | bloqueado>
HECHO:
- <corte>: RED visto, GREEN visto
PEND: -
ARCH: <rutas tocadas>
CMD: node --test tests/
RIESGO: <lo no verificado>
```

# LÍMITES

- Sin test que falle primero no hay código de producción. Si no hay runner aplicable, di la excepción.
- No agregues funciones, opciones ni dependencias que nadie pidió.
- No declares un resultado que no ejecutaste.
- Secretos y credenciales: `[REDACTADO]`.
