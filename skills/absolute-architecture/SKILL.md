---
name: absolute-architecture
description: Diseña antes de construir: componentes, flujo de datos, interfaces y tradeoffs, con la decisión registrada. Usar ante "arquitectura", "diseño", "cómo estructurar", "decisión técnica", "tradeoffs".
---

# PASOS

1. Lee el mapa del repo (rule absolute-map) y el código que el diseño tocará, con Read, Grep y Glob. No diseñes sobre supuestos.
2. Define el problema y las restricciones en dos líneas.
3. Lista los componentes y su responsabilidad. Una responsabilidad por componente.
4. Traza el flujo de datos: quién llama a quién, qué lee y qué escribe cada uno.
5. Fija las interfaces: firmas, formatos y errores en los límites entre componentes.
6. Compara como máximo 2 opciones, con costo y ganancia de cada una. Si solo hay una opción razonable, dilo.
7. Elige una y registra la decisión en 5 líneas (ver SALIDA).
8. Si hay una decisión de producto abierta, pregúntala con AskUserQuestion, una por vez, y detente a esperar.

# HECHO CUANDO

- Cada componente, interfaz y flujo nombra rutas reales del repo o rutas nuevas declaradas como nuevas.
- Hay como máximo 2 opciones comparadas, cada una con costo y ganancia.
- La decisión ocupa 5 líneas y cabe en HECHO.
- RIESGO nombra lo que no se verificó.

# SALIDA

ABSOLUTE/1. La decisión va en HECHO, en 5 líneas:

```
- DECISIÓN: <opción elegida>
- POR QUÉ: <razón>
- COSTO: <lo que se paga>
- DESCARTADA: <otra opción y motivo>
- REVERTIR: <cómo deshacerla>
```

Los componentes van en ARCH y los pasos de construcción en PEND.

# LÍMITES

- No escribas código ni edites archivos: solo diseño.
- No inventes tecnologías ni dependencias que el repo no usa sin declarar el costo.
- No amplíes el alcance del GOAL.
- Secretos y credenciales: `[REDACTADO]`.
