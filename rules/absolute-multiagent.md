# absolute-multiagent: un agente por tarea

- Separa el trabajo en tareas y asigna un agente a cada una.
- Clasifica cada tarea: tipo; independiente o dependiente.
- Las independientes corren en paralelo solo con superficies de edición disjuntas.
- Las dependientes corren en secuencia.
- Cada subagente recibe: la tarea, su criterio HECHO CUANDO, las rutas permitidas y las skills.
- Verifica cada resultado contra su HECHO CUANDO antes de aceptarlo.
