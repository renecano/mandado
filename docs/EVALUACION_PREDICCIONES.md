# Evaluación de la predicción de recompra

Estado: **método, código y pruebas listos; resultados pendientes de descargar el dataset.** No se reporta ninguna cifra hasta correr el backtest con datos reales: las series inventadas de las pruebas unitarias solo verifican que las métricas y los métodos se comportan como deben.

## Qué predice la app

Para cada producto que un hogar ha comprado, `src/features/restock/predict.ts` estima **cuándo se vuelve a comprar**:

1. Intervalos entre compras (días distintos; las compras del mismo día cuentan una).
2. Estimación = mediana de los últimos 8 intervalos del hogar, **mezclada con un valor típico de la categoría** con peso `n / (n + 2)` para el historial: con un solo intervalo pesa 1/3, con 8 pesa 80 %. Con una sola compra (sin intervalos) usa la categoría sola: es el **arranque en frío**.
3. Incertidumbre: con 3 o más intervalos, dispersión robusta (MAD) del hogar; con menos, la de la categoría; siempre mezcladas con el mismo peso. La app muestra "probablemente entre X e Y días".
4. Sugerencia si se espera que se acabe en ≤ 3 días (o ya pasó hasta 1.5 intervalos), no está pendiente en la lista y no se descartó hace poco.

Los valores típicos por categoría (`CATEGORY_PRIORS`) están **puestos a mano** (p. ej. lácteos 7 días, limpieza 35): son un punto de partida razonable, **no una medición con datos mexicanos**. Con historial propio pesan cada vez menos.

Descartes: se guardan (`restock_dismissals`) y se usan. Callan el producto la mitad de su intervalo (3–14 días), el doble o triple si ya se descartó antes en 60 días, y 60 días si se descartó 3 veces sin comprarlo en medio.

## Backtest

**Datos:** "The Complete Journey" de dunnhumby (fuente, licencia y límites en [DATOS_EXTERNOS.md](DATOS_EXTERNOS.md)). Producto = `COMMODITY_DESC`, categoría = `DEPARTMENT`, devoluciones y cupones excluidos.

**Protocolo.** El tiempo se parte en un día de corte (por defecto 2/3 del rango). Los valores típicos por categoría se **aprenden solo con lo anterior al corte**; se mide en lo posterior, usando para cada predicción todo el historial hasta ese momento.

**Métodos comparados**

| Método                | Qué hace                                                                                                                                |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Intervalo fijo        | Mediana global de intervalos (lo mismo para todo).                                                                                      |
| Último intervalo      | Repite el último intervalo del hogar.                                                                                                   |
| Mediana de intervalos | Mediana del hogar, sin categoría.                                                                                                       |
| Mediana + categoría   | El método de la app, con valores típicos por categoría **aprendidos del conjunto de entrenamiento** (en la app son los puestos a mano). |

**Métricas**

- **MAE en días** al predecir el intervalo hasta la siguiente compra, por tramo de historial (0 intervalos = arranque en frío; 1–2; 3–5; 6+).
- **"Se acaba en los próximos N días"** (N = 3, 7, 14), revisado cada 7 días tras el corte para productos con ≥ 2 compras: positivo real = la siguiente compra cae dentro de N días. **Precisión, exhaustividad y F1**, junto con la **tasa base** (un método que dijera "sí" a todo tendría exhaustividad 100 % y precisión igual a la tasa base). Se omiten los momentos cuyo futuro ya no está en los datos.

Reproducir: descargar el dataset, dejar `transaction_data.csv` y `product.csv` en una carpeta fuera del repo y correr `npm run backtest:restock -- --dir <carpeta> --out docs/…`.

## Qué implica que el dataset no sea mexicano

- Es una cadena de EE. UU., compras grandes y espaciadas (típicamente semanales) de hogares con tarjeta de lealtad; la canasta, la frecuencia y los precios difieren de comprar en tianguis, tienditas, Oxxo o club de precio.
- Los intervalos medidos ahí **no** sirven como valores típicos para México: por eso los de la app son manuales y se declaran como tales. Lo que el backtest evalúa es la **estructura del método** (mediana robusta + mezcla con la categoría + comparación contra reglas simples), no los números.
- Un producto en el dataset es una "commodity" (p. ej. "FLUID MILK PRODUCTS"), no una marca: es el análogo de "Leche" en la lista de la familia.
- Los datos reales de Mandado todavía no existen en cantidad. La evaluación sobre ellos solo será posible con meses de uso; hasta entonces la calidad en la app es una **hipótesis respaldada por el backtest**, no una medición.

## Resultados

Pendiente: se llenan al correr el backtest. (Fecha de la corrida, número de hogares y series irán aquí.)
