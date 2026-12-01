---
name: absolute-ultracode
description: Modo intensivo: reparto en unidades independientes con un agente por unidad en paralelo y verificación adversarial hasta que no aparezca nada nuevo. Usar con INTENSIDAD ultracode o ante "ultracode", "a fondo", "máxima verificación".
---

# PASOS

1. Parte de un GOAL confirmado con INTENSIDAD ultracode y de un plan aprobado.
2. Divide el trabajo en unidades independientes: cada una con su código, sus tests y sus docs, y con superficies de edición disjuntas. Lo dependiente va en secuencia.
3. Lanza un agente por unidad, en paralelo, con la herramienta Agent. Pasa a cada uno la tarea, HECHO CUANDO, las rutas permitidas y las skills. Una unidad que necesita el mismo archivo que otra no corre en paralelo.
4. Cuando terminan, haz una comprobación de costura con la suite completa (`node --test tests/`).
5. Verificación adversarial: lanza revisores independientes con absolute-review, que nunca revisan lo que ellos escribieron. Su tarea es romper el cambio, no aprobarlo.
6. Corrige los hallazgos con absolute-fix y repite la ronda de revisión sobre lo corregido.
7. Para cuando una ronda completa no encuentra nada nuevo, o cuando el usuario lo pida.

# HECHO CUANDO

- Cada unidad cumple su HECHO CUANDO, comprobado con un comando.
- La suite completa pasa tras unir las unidades.
- La última ronda adversarial no produjo hallazgos nuevos.
- Todo lo descartado o no verificado está informado.

# SALIDA

ABSOLUTE/1: en HECHO, las unidades y las rondas con su resultado; en RIESGO, lo descartado y por qué.

# LÍMITES

- Sin atajos: no omitas la ronda adversarial.
- Una ronda de corrección por hallazgo; no repitas la misma sin una hipótesis nueva.
- Sin superficies solapadas entre agentes paralelos.
- Informa lo que se descartó. Nunca lo ocultes.
- Secretos y credenciales: `[REDACTADO]`.
