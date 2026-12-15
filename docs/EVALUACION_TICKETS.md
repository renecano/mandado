# Evaluación del lector de tickets

Estado: **método y herramientas listos; resultados pendientes de las fotos reales** (se piden 20–30 tickets de varias cadenas). No se reporta ningún número hasta tenerlos: los tickets inventados de las pruebas unitarias **no** son la evaluación.

## Qué se mide

Sobre un set de fotos reales etiquetadas a mano, para el lector (`src/features/receipts`) y para una **línea base** (`baseline.ts`: regex sobre las líneas del OCR tal cual, coincidencia exacta de palabras, sin corrección de errores ni emparejamiento difuso):

| Métrica                              | Definición                                                                                                                                                                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tienda detectada                     | % de tickets donde la cadena detectada coincide con la etiquetada (o ambas "ninguna"). Se cuentan aparte las detecciones **equivocadas**, peores que no detectar.                                                                  |
| Fecha / Total                        | % de tickets con la fecha / el total exactos.                                                                                                                                                                                      |
| Renglones: precisión y exhaustividad | Un renglón predicho es correcto si se **alinea** con uno etiquetado (similitud de descripción ≥ 0.6, uno a uno) **y** su importe es exacto al centavo. Precisión = correctos / predichos; exhaustividad = correctos / etiquetados. |
| Error de precio                      | Error absoluto medio en pesos, sobre los renglones alineados por descripción.                                                                                                                                                      |
| Emparejados: exhaustividad           | De los renglones etiquetados con un artículo de la lista, % que el lector ligó al artículo correcto.                                                                                                                               |
| Emparejados: precisión               | De los emparejamientos que propuso, % correctos.                                                                                                                                                                                   |

Todo se reporta **global y por cadena**. Una cadena con pocos tickets se marca así; no se infiere de dos casos.

## Cómo se arma el set (privacidad)

1. Fotos de tickets reales, con nombre, tarjeta, RFC y dirección tapados. **Se quedan en la laptop**, en `eval/tickets/` (ignorado por git: son compras reales de una familia). Solo se publican los agregados.
2. El OCR corre **en el teléfono** (el mismo motor que usa la app): pantalla "Evaluación de OCR" de la app de desarrollo (Tickets y compras → botón al final, solo en builds de desarrollo). Elige las fotos, comparte el texto resultante (sin imágenes) y `npm run eval:split -- <archivos>` lo separa en `eval/tickets/<id>.ocr.json`. El `<id>` es el nombre del archivo de la foto sin extensión.
3. Etiquetado a mano: `eval/tickets/<id>.label.json`

```json
{
  "id": "IMG_20261214_183200",
  "chain": "walmart",
  "date": "2026-12-14",
  "total": 110.63,
  "pending": ["Leche", "Huevo", "Plátano"],
  "lines": [
    { "description": "LECHE LALA ENTERA 1L", "total": 27.5, "item": "Leche" },
    { "description": "BOLSA", "total": 0.5, "item": null }
  ]
}
```

`chain` es la clave del catálogo (`costco`, `sams-club`, `walmart`, `bodega-aurrera`, `soriana`, `chedraui`, `la-comer`, `garis`, `oxxo`) o `null` si la tienda no es del catálogo. `pending` es una lista de pendientes plausible para ese ticket (lo que se habría escrito en la lista); `item` dice qué pendiente cubre cada renglón, o `null`.

4. `npm run eval:tickets` imprime las tablas (y los tickets con tienda/fecha/total mal, solo en consola) y `-- --out docs/…` escribe el resumen de agregados.

## Honestidad sobre el método

- El set lo etiqueta una sola persona; no hay segunda opinión que mida el acuerdo entre etiquetadores.
- Los parámetros del lector (diccionario de cadenas, umbrales de emparejamiento) se ajustan **mirando estos mismos tickets**; por eso los números de ajuste son optimistas. Para reportarlo con honestidad, el set se divide: los primeros tickets de cada cadena se usan para ajustar y los demás solo para medir (`npm run eval:tickets -- --holdout 2` aparta los primeros 2 de cada cadena como "ajuste" y reporta aparte la medición con el resto).
- La lista `pending` de cada ticket es construida por quien etiqueta: mide el emparejamiento en condiciones plausibles, no en el uso real.
- 20–30 tickets dan intervalos de confianza amplios, sobre todo por cadena.

## Resultados

Pendiente: se llenan al correr el set real. (Fecha de consulta y tamaño del set irán aquí.)
