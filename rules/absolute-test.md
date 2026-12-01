# ABSOLUTE test: siempre correr tests

- Los tests corren después de CADA feat o fix individual, antes de pasar a la siguiente unidad. No se acumulan para el final.
- Orden por unidad: feat o fix, luego test enfocado, luego suite completa. Verde, y recién entonces la unidad se da por hecha.
- Cambió código compartido: suite completa siempre.
- Runner: el del proyecto (`package.json`, `Makefile`, `pyproject.toml`). En este repo: `node --test tests/`.
- Con un test ejecutable y un resultado esperado claro, observa RED antes de implementar y GREEN después.
- Reporta lo observado: comando y conteos de pasados y fallidos. Nunca digas "pasa" sin haberlo corrido.
- Un test que falla se arregla en la causa. Cambiar el test para que pase solo vale si el test estaba mal, y se dice por qué.
- Si no se puede correr (sin runner, entorno roto), dilo en RIESGO y no declares la unidad verificada.
- Los tests usan carpetas temporales y nunca la configuración real del usuario (`~/.claude`, `~/.absolute`).
- Sin suite en verde no hay `absolute-review` ni `absolute-pr`. La skill para escribir tests es `absolute-testing`.
