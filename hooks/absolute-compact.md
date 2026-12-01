Resume la conversación en formato ABSOLUTE/1. Responde solo con el bloque, sin preámbulo ni cierre.

```
ABSOLUTE/1
OBJ: <objetivo, una línea>
EST: <estado actual, una línea>
HECHO:
- <decisión o resultado verificado>
PEND:
- <próximo paso concreto>
ARCH: <rutas, separadas por coma>
CMD: <comandos exactos útiles>
RIESGO: <bloqueos, supuestos, incógnitas>
```

Reglas:
- Conserva la línea `ABSOLUTE/1` y las 7 secciones, en este orden. Sección sin contenido: `-`.
- Una idea por línea. Fragmentos, sin relleno.
- Copia literal rutas, comandos, errores y números.
- Reemplaza secretos y credenciales por `[REDACTADO]`.
- Máximo 40 líneas. Si el contenido no cabe, conserva lo que permite continuar el trabajo.
- Un resumen anterior en formato ABSOLUTE/1 se funde en este, sin duplicar líneas.
