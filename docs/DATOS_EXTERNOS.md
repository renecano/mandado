# Datos externos: fuente, licencia, fecha de consulta y límites

Este proyecto no redistribuye ningún dato externo: los archivos se descargan a la laptop de quien reproduce las mediciones y solo se publican agregados.

## dunnhumby — "The Complete Journey" (backtest de predicción, Fase 5)

| Campo                   | Valor                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fuente                  | https://www.dunnhumby.com/source-files/ (sección "The Complete Journey")                                                                                                                                                                                                                                                                                                  |
| Qué es                  | Según la página: "household level transactions over two years from a group of 2,500 households who are frequent shoppers at a retailer" (una cadena de EE. UU.), con atributos de hogares y contactos de marketing de algunos.                                                                                                                                            |
| Consultado              | 2026-12-15                                                                                                                                                                                                                                                                                                                                                                |
| Licencia                | **La página del dataset no declara una licencia.** Lo único publicado son los términos generales del sitio (https://www.dunnhumby.com/terms-and-conditions/), que permiten descargar para "research, personal or non-commercial purposes" sin modificar el material y piden permiso escrito para otros usos. La página sugiere usos de "classroom" e "academic research". |
| Qué se hace con él aquí | Evaluación de investigación no comercial: se descarga, se corre el backtest y se publican **solo métricas agregadas** (MAE, precisión, exhaustividad). No se republica ni se incluye ningún archivo ni fila.                                                                                                                                                              |
| Cuenta                  | La página no muestra un registro previo a la descarga; si el botón pide uno, lo hace la persona que descarga. No se verificó el flujo (la página usa un botón de descarga).                                                                                                                                                                                               |
| Qué NO cubre            | Hogares de EE. UU. con otra canasta, otros precios y otros hábitos (supermercado grande semanal, no tienditas ni mercado). No es México. Ver "Qué implica" en [EVALUACION_PREDICCIONES.md](EVALUACION_PREDICCIONES.md).                                                                                                                                                   |

La ambigüedad de licencia es un riesgo conocido: si se quiere publicar más que agregados, hay que pedir permiso a dunnhumby. Decisión abierta para la persona dueña del proyecto.

### Versión usada en el backtest (2026-12-23)

Los resultados publicados no salen de la página de dunnhumby, sino del paquete de R [`completejourney`](https://github.com/bradleyboehmke/completejourney) 1.1.1, que redistribuye la versión 2.0 del mismo estudio (84.51°): un año, 2,469 hogares, 1,469,307 renglones. El paquete declara licencia **CC0**. Se descargó de su repositorio de GitHub (`data/transactions.rds` y `data/products.rda`). Aun así, este repo solo publica agregados.

## Profeco — "Quién es Quién en los Precios" (precios de referencia, Fase 5)

Estado: **no verificado; no se usa ni se simula ningún dato.**

- Lo que sí se confirmó (2026-12-15, vía búsqueda web): el programa recaba y difunde diariamente precios al menudeo de productos en distintos establecimientos; hay un sitio de consulta en https://qqp.profeco.gob.mx y notas de prensa que mencionan "datos abiertos del Programa Quién es Quién en los Precios".
- Lo que **no** se pudo verificar: si hay archivos descargables, su licencia en datos.gob.mx, la frecuencia de actualización, las columnas, el rango de fechas y si incluyen Toluca/Metepec. Las páginas de datos.gob.mx respondieron 403 a la herramienta de consulta automática y la de Profeco no entregó contenido legible sin un navegador.
- Por eso: **no hay precios de referencia en la app** y no se inventan. Pendiente de que la persona dueña del proyecto abra las páginas en un navegador (pasos en la guía de entrega) y confirme: ¿hay descarga?, ¿qué licencia dice?, ¿cada cuánto se actualiza?, ¿aparecen tiendas de Toluca/Metepec?
- Si resulta viable, el diseño previsto es: importar solo tiendas y productos de Toluca/Metepec a una tabla de solo lectura con la **fecha de corte visible** en pantalla, y mostrarlo como "Referencia Profeco (corte DD/MM/AAAA)", nunca como precio de la tienda del hogar.
