---
name: absolute-testing
description: Escribir tests. Úsala tras cada feat o fix individual, al crear o cambiar comportamiento, al corregir un bug (test de regresión) o cuando falten tests; palabras clave: test, tests, cobertura, regresión, TDD.
---

# PASOS

1. Identifica el comportamiento y su interfaz pública (comando, función exportada, endpoint). Testea por ahí, no por internos.
2. Escribe un test por cada regla pedida. Nómbralo con la regla, no con la función.
3. Observa RED: corre el test y confirma que falla por la razón correcta antes de implementar.
4. Afirma todo efecto observable de la regla: salida, código de salida, datos persistidos, mensajes de error.
5. Cubre los casos que la propia regla nombra, más borde y error: vacío, nulo, tipo erróneo, duplicado, límite, entrada manipulada.
6. Para cada comando u opción existente que tocaste, agrega un test que pruebe su comportamiento anterior. No agregues otros casos.
7. Aísla: carpeta temporal, `ABSOLUTE_HOME` o `home` explícito, sin red, sin reloj ni azar sin controlar. Nunca la configuración real.
8. Observa GREEN con la implementación mínima. Corre el test enfocado y luego la suite completa, tras cada feat o fix individual.
9. Comprueba que el test muerde: rompe a propósito el código bajo prueba y confirma que falla. Restaura.

# HECHO CUANDO

- Cada regla pedida tiene su test y cada test falló antes de la implementación.
- Los tests pasan y no dependen del orden ni del entorno del usuario.
- La suite completa está en verde tras esta unidad, con los conteos observados.
- No quedan temporales ni archivos de prueba dentro del repo.

# SALIDA

```
ABSOLUTE/1
OBJ: <qué comportamiento cubren los tests>
EST: <verde | rojo>, <pasados>/<total>
HECHO:
- <test: regla que prueba>
PEND: -
ARCH: <archivos de test>
CMD: <comando del runner> -> <pasados>/<total>
RIESGO: <lo no cubierto o no corrido>
```

# LÍMITES

- Sin tests que pasan siempre ni que repiten la implementación.
- Sin mocks de lo que se puede ejecutar de verdad.
- Si no hay runner, decláralo en RIESGO y propón el mínimo.
