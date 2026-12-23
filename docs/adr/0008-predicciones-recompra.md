# ADR 0008 — Predicción de recompra y sugerencias (Fase 5)

- Estado: aceptada
- Fecha: 2026-12-18

## Contexto

La familia compra lo mismo cada tanto (leche, huevo, papel). Si la app sabe cuándo suele acabarse, puede sugerirlo antes de que falte. Los datos propios son pocos al principio y las compras reales (de tienda o tianguis) son irregulares.

## Decisiones

- **Se calcula en el teléfono**, sobre `purchases` (ya sincronizada y escrita por el servidor, ADR 0007). Sin tabla de predicciones: funciona sin conexión, no se duplica información, no hay un servicio que mantener y los datos de compras no salen del teléfono para predecir. El costo: la lógica vive en la app (TypeScript, probada) y no se puede consultar desde el servidor.
- **Método simple y robusto, no un modelo entrenado.** Mediana de los últimos 8 intervalos del hogar, mezclada con un valor típico de la categoría con peso `n/(n+2)` para el historial. La mediana resiste viajes y semanas raras; la mezcla da el **arranque en frío por categoría** y evita que un solo intervalo atípico domine. Se descartó un modelo estadístico más complejo (Croston, Poisson/Gamma, ML) porque con 2–10 compras por producto no hay datos para sostenerlo y la regla simple es explicable al usuario ("cada ~7 días, la última hace 8").
- **Los valores típicos por categoría son manuales** y se declaran así. El dataset público es de EE. UU.; usar sus intervalos como "valores de México" sería falso. El backtest evalúa la **estructura** del método.
- **Incertidumbre visible:** rango "entre X e Y días" (dispersión robusta del hogar mezclada con la de la categoría) y aviso cuando solo hay categoría.
- **Descartes registrados y usados** (`restock_dismissals`, compartidos por el hogar): enfriamiento de la mitad del intervalo (3–14 días), el doble o triple si se repite en 60 días, 60 días tras tres descartes sin compra. La clave del producto y el día los fija el servidor.
- **Sugerencias conservadoras:** solo si se acaba en ≤ 3 días (o ya pasó, hasta 1.5 intervalos: después se asume que se dejó de comprar), no está pendiente en la lista y no fue descartado. Nunca se agrega nada solo.
- **Evaluación con backtest en un dataset público** contra tres baselines (intervalo fijo, último intervalo, mediana). Ver [EVALUACION_PREDICCIONES.md](../EVALUACION_PREDICCIONES.md). El resultado decide si la mezcla con la categoría justifica su complejidad; si no mejora a la mediana, se dice. (Corrido el 2026-12-23: sí la mejora, sobre todo con poco historial, aunque ahí un intervalo fijo se equivoca menos.)
- **Precios de referencia de Profeco: no se implementan.** No se pudo verificar que haya datos descargables, su licencia ni su cobertura de Toluca/Metepec; no se simula nada (ver [DATOS_EXTERNOS.md](../DATOS_EXTERNOS.md)).

## Límites

- Hasta que el hogar acumule compras (unas 3 por producto) las sugerencias se apoyan en valores manuales por categoría.
- No distingue marcas, presentaciones ni cantidad comprada (comprar 2 leches no alarga el intervalo).
- Cambios de hábito tardan en reflejarse (la mediana es lenta a propósito).
- Compras fuera de la app (sin palomear ni ticket) no existen para la predicción.
