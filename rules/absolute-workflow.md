# absolute-workflow: flujo de trabajo

- Toda tarea entra por un flujo: plan, feat, review, fix, pr.
- Orden: plan, feat, review, pr; fix devuelve a review.
- pr solo después de review aprobado.
- Nombra el flujo al empezar la tarea.
- Tras cada feat o fix corre test (rule absolute-test; skill absolute-testing).
- plan produce la lista de tareas con la skill absolute-tasks; las tareas viven en la base (rule absolute-task).
- Skills de cada flujo: absolute-plan, absolute-feat, absolute-review, absolute-fix, absolute-pr.
