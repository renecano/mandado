# IA responsable

Este documento dice qué hace con modelos o heurísticas automáticas cada fase de Mandado, qué datos toca, qué se guarda y qué puede fallar. Se completa con cada fase.

## Fase 4 — lectura de tickets (OCR)

**Qué hace.** Convierte la foto de un ticket en un borrador: tienda, fecha, total y renglones con su precio, y propone qué artículos de la lista ya se compraron. La persona **revisa y confirma** antes de que algo se guarde; nada se marca como comprado sin esa confirmación.

**Dónde corre.** En el teléfono. El texto se reconoce con Google ML Kit (modelo latino empaquetado en la app: no descarga nada y no manda la imagen a ningún servidor). El interpretado y el emparejamiento son código propio que corre también en el teléfono. **Ninguna foto ni texto de ticket sale del dispositivo por defecto.** No se usa ningún modelo de visión en la nube; si se llegara a comparar con uno, se pedirá permiso expreso antes (costo, llave y privacidad).

**Qué se guarda y qué no.**

- La foto: **no se guarda**. El archivo temporal se borra apenas termina el OCR de cada página, también si el OCR falla (prueba: `scan.test.ts`). El borrador entre la pantalla de escaneo y la de revisión vive solo en memoria.
- Lo confirmado: tienda, fecha, total y cada renglón (texto leído, descripción corregida, cantidad, importe, artículo ligado). Se sincroniza con el hogar como el resto de la lista, protegido por las mismas reglas de acceso (solo miembros del hogar; ver [DATA_MODEL.md](DATA_MODEL.md)).
- Un ticket guardado se puede borrar; sus compras salen del historial.
- Nunca se guarda el número de tarjeta ni datos fiscales: el lector solo conserva renglones con importe y descarta filas de pago, tarjeta, RFC y folio.

**Límites y riesgos.**

- Se equivoca: tickets desvaídos, arrugados, con poca luz o con letra inusual producen precios, fechas o nombres mal leídos. Por eso hay pantalla de revisión, avisa si los renglones no suman el total y ofrece los emparejamientos dudosos sin marcarlos.
- Puede detectar la tienda equivocada. En la evaluación se cuenta aparte (ver [EVALUACION_TICKETS.md](EVALUACION_TICKETS.md)).
- Está pensado para tickets impresos de las 9 cadenas del catálogo de México; no se espera que funcione con tickets de otros países ni con tickets manuscritos. Qué tan bien lee cada cadena se mide con fotos reales (pendiente).
- Sesgo de la evaluación: las fotos las aporta una sola familia en una región, con un teléfono; no representa todos los tickets del país.
- Los datos de la familia no se usan para entrenar ningún modelo: el lector son reglas y un emparejamiento de texto, y el OCR es un modelo preentrenado de Google que corre sin conexión.

**Medición.** Método y resultados en [EVALUACION_TICKETS.md](EVALUACION_TICKETS.md). Mientras ahí diga "pendiente", no hay cifras: no se afirma ninguna precisión.

## Fase 5 — predicciones

**Qué hace.** Sugiere "se te está acabando X (≈2 días)" a partir de las fechas en que el hogar compró ese producto. No es un modelo entrenado con datos de otras personas: es una mediana de intervalos mezclada con un valor típico por categoría (reglas y estadística simple, calculadas en el teléfono).

**Qué datos usa.** Solo el historial de compras del propio hogar (`purchases`) y los descartes. Nada sale del teléfono para calcularlo.

**Incertidumbre.** Se muestra como rango ("probablemente entre 1 y 4 días") y, cuando hay una sola compra, se avisa que es un estimado por categoría.

**Control de la persona.** Cada sugerencia se puede agregar o descartar; los descartes se registran y hacen que ese producto calle varios días (y más si se repite). Nunca se agrega nada solo a la lista.

**Límites.** Los valores típicos por categoría son manuales, no medidos con datos mexicanos. Un cambio de hábito (vacaciones, visitas, dieta) produce sugerencias equivocadas hasta que el historial se ajusta. El backtest usa un dataset de EE. UU. que no representa a una familia mexicana (ver [EVALUACION_PREDICCIONES.md](EVALUACION_PREDICCIONES.md) y [DATOS_EXTERNOS.md](DATOS_EXTERNOS.md)); mientras sus resultados digan "pendiente", no se afirma ninguna precisión.
