# Evaluación de la predicción de recompra

Estado: **backtest corrido el 2026-12-23** con 2,469 hogares de EE. UU. Con historial (6 intervalos o más) el método de la app es el mejor de los cuatro, por poco; con poco historial pierde contra un intervalo fijo. Detalle en [Resultados](#resultados).

## Qué predice la app

Para cada producto que un hogar ha comprado, `src/features/restock/predict.ts` estima **cuándo se vuelve a comprar**:

1. Intervalos entre compras (días distintos; las compras del mismo día cuentan una).
2. Estimación = mediana de los últimos 8 intervalos del hogar, **mezclada con un valor típico de la categoría** con peso `n / (n + 2)` para el historial: con un solo intervalo pesa 1/3, con 8 pesa 80 %. Con una sola compra (sin intervalos) usa la categoría sola: es el **arranque en frío**.
3. Incertidumbre: con 3 o más intervalos, dispersión robusta (MAD) del hogar; con menos, la de la categoría; siempre mezcladas con el mismo peso. La app muestra "probablemente entre X e Y días".
4. Sugerencia si se espera que se acabe en ≤ 3 días (o ya pasó hasta 1.5 intervalos), no está pendiente en la lista y no se descartó hace poco.

Los valores típicos por categoría (`CATEGORY_PRIORS`) están **puestos a mano** (p. ej. lácteos 7 días, limpieza 35): son un punto de partida razonable, **no una medición con datos mexicanos**. Con historial propio pesan cada vez menos.

Descartes: se guardan (`restock_dismissals`) y se usan. Callan el producto la mitad de su intervalo (3–14 días), el doble o triple si ya se descartó antes en 60 días, y 60 días si se descartó 3 veces sin comprarlo en medio.

## Backtest

**Datos:** "The Complete Journey" 2.0 (84.51°/dunnhumby), en la versión del paquete de R `completejourney`: un año, 2,469 hogares, 1,469,307 renglones (fuente, licencia y límites en [DATOS_EXTERNOS.md](DATOS_EXTERNOS.md)). Producto = `COMMODITY_DESC` (`product_category` en el paquete), categoría = `DEPARTMENT`, devoluciones y cupones excluidos.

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

Reproducir (los datos van en una carpeta fuera del repo):

```bash
base=https://raw.githubusercontent.com/bradleyboehmke/completejourney/master/data
curl -O "$base/transactions.rds" && curl -O "$base/products.rda"
python scripts/completejourney-to-csv.py .     # necesita pyreadr y pandas
npm run backtest:restock -- --dir <carpeta>    # unos 20 segundos
```

También acepta `transaction_data.csv` y `product.csv` descargados de la página de dunnhumby.

## Qué implica que el dataset no sea mexicano

- Es una cadena de EE. UU., compras grandes y espaciadas (típicamente semanales) de hogares con tarjeta de lealtad; la canasta, la frecuencia y los precios difieren de comprar en tianguis, tienditas, Oxxo o club de precio.
- Los intervalos medidos ahí **no** sirven como valores típicos para México: por eso los de la app son manuales y se declaran como tales. Lo que el backtest evalúa es la **estructura del método** (mediana robusta + mezcla con la categoría + comparación contra reglas simples), no los números.
- Un producto en el dataset es una "commodity" (p. ej. "FLUID MILK PRODUCTS"), no una marca: es el análogo de "Leche" en la lista de la familia.
- Los datos reales de Mandado todavía no existen en cantidad. La evaluación sobre ellos solo será posible con meses de uso; hasta entonces la calidad en la app es una **hipótesis respaldada por el backtest**, no una medición.

## Resultados

Fecha de la corrida: 2026-12-23.

- Hogares: 2469. Series (hogar × producto): 224173; con 2 compras o más: 142820.
- Días de datos: 1–366. Corte: día 244 (los valores típicos por categoría se aprenden solo con lo anterior; se mide lo posterior).
- "Producto" = COMMODITY_DESC; "categoría" = DEPARTMENT; compras del mismo día cuentan una vez; se excluyen devoluciones y cupones.

### Error al predecir cuándo se vuelve a comprar (MAE, días; menor es mejor)

| Intervalos propios previos            | Eventos | Intervalo fijo (mediana global) | Último intervalo | Mediana de intervalos del hogar | Mediana + categoría (el método de la app) |
| ------------------------------------- | ------: | ------------------------------: | ---------------: | ------------------------------: | ----------------------------------------: |
| 0 (una sola compra: arranque en frío) |    8821 |                           21.87 |            21.87 |                           21.87 |                                     21.87 |
| 1-2                                   |   23375 |                           20.57 |            76.65 |                           75.70 |                                     31.31 |
| 3-5                                   |   34908 |                           17.88 |            38.36 |                           26.88 |                                     20.86 |
| 6+                                    |  152210 |                           11.09 |            14.43 |                            9.88 |                                      9.75 |
| Todos                                 |  219314 |                           13.61 |            25.17 |                           20.08 |                                     14.31 |

### "Se acaba en los próximos 3 días" (revisado cada 7 días, productos con ≥2 compras)

Momentos evaluados: 2286224. Tasa base de positivos (qué tan frecuente es que sí ocurra): 6.0 %.

| Método                                    | Precisión | Exhaustividad |     F1 |
| ----------------------------------------- | --------: | ------------: | -----: |
| Intervalo fijo (mediana global)           |     7.5 % |        32.0 % | 12.1 % |
| Último intervalo                          |     8.4 % |        35.3 % | 13.5 % |
| Mediana de intervalos del hogar           |     8.5 % |        39.4 % | 14.0 % |
| Mediana + categoría (el método de la app) |     7.7 % |        36.8 % | 12.7 % |

### "Se acaba en los próximos 7 días" (revisado cada 7 días, productos con ≥2 compras)

Momentos evaluados: 2144103. Tasa base de positivos (qué tan frecuente es que sí ocurra): 11.8 %.

| Método                                    | Precisión | Exhaustividad |     F1 |
| ----------------------------------------- | --------: | ------------: | -----: |
| Intervalo fijo (mediana global)           |    15.6 % |        42.0 % | 22.7 % |
| Último intervalo                          |    16.6 % |        41.4 % | 23.7 % |
| Mediana de intervalos del hogar           |    17.3 % |        47.7 % | 25.4 % |
| Mediana + categoría (el método de la app) |    16.6 % |        48.1 % | 24.7 % |

### "Se acaba en los próximos 14 días" (revisado cada 7 días, productos con ≥2 compras)

Momentos evaluados: 2003611. Tasa base de positivos (qué tan frecuente es que sí ocurra): 20.8 %.

| Método                                    | Precisión | Exhaustividad |     F1 |
| ----------------------------------------- | --------: | ------------: | -----: |
| Intervalo fijo (mediana global)           |    29.9 % |        64.1 % | 40.8 % |
| Último intervalo                          |    28.5 % |        48.2 % | 35.8 % |
| Mediana de intervalos del hogar           |    29.5 % |        56.7 % | 38.8 % |
| Mediana + categoría (el método de la app) |    29.0 % |        60.2 % | 39.2 % |

### Qué dicen

- **Mezclar con la categoría sí vale la pena.** Baja el error total de 20.1 a 14.3 días contra usar solo la mediana del hogar. Con 1 o 2 intervalos la diferencia es enorme (31.3 contra 75.7).
- **Con historial, el método de la app gana, pero por poco:** 9.75 días de error contra 9.88 de la mediana y 11.09 del intervalo fijo.
- **Con poco historial pierde.** Con 1 a 5 intervalos, decir siempre «16 días» se equivoca menos. Ahí la desventaja es grande, así que el intervalo fijo también gana en el total (13.6 contra 14.3).
- **«Se acaba pronto» acierta poco.** A 3 días la precisión es 7.7 % y la tasa base 6.0 %: mejor que el azar, no mucho más. A 14 días, 29.0 % contra 20.8 %. En los tres plazos, otro método simple tiene un F1 un poco mayor: la mediana del hogar a 3 y 7 días, el intervalo fijo a 14. La sugerencia sirve como recordatorio que se puede descartar, no como pronóstico.

### Qué no se cambió, y por qué

Con las compras anteriores al corte se probó cuánto debe pesar la categoría (`PRIOR_WEIGHT`, validando en los días 163 a 243):

| Peso de la categoría | MAE total | 1–2 intervalos | 3–5 intervalos | 6 o más |
| -------------------- | --------: | -------------: | -------------: | ------: |
| 2 (el de la app)     |     10.80 |          20.99 |          14.21 |    7.22 |
| 4                    |      9.96 |          16.14 |          12.92 |    7.32 |
| 8                    |      9.61 |          13.78 |          12.04 |    7.54 |
| 12                   |      9.59 |          13.24 |          11.76 |    7.72 |

Aquí convendría un peso mayor, pero estos valores por categoría están **medidos** y los de la app están **puestos a mano**. Subir el peso le daría más fuerza a una suposición: un producto sin categoría que se compra cada 7 días, con 5 intervalos, pasaría de estimarse en 11 días a 13. Se queda en 2 hasta tener compras mexicanas con qué medir las categorías.

### Límites de esta medición

- El error solo cuenta compras cuya siguiente compra cae dentro de los datos (hasta 122 días después del corte). Los productos que se compran muy de vez en cuando pesan de menos.
- «Se acaba pronto» aplica a los cuatro métodos la misma regla de la app: con más de 1.5 intervalos de atraso, el producto ya no se sugiere. La primera corrida no la aplicaba y daba precisiones más bajas (5.3 % a 3 días para el método de la app); se corrigió porque no medía lo que la app hace.
