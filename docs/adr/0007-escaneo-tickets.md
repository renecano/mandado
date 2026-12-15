# ADR 0007 — Escaneo de tickets e historial de compras (Fase 4)

- Estado: aceptada
- Fecha: 2026-12-17

## Contexto

Después de comprar, la familia tiene el ticket en la mano: tiene la tienda, la fecha y los precios reales. Escanearlo debería marcar lo comprado, guardar el precio por tienda y alimentar el historial que usará la predicción de la Fase 5, sin que nadie teclee. Los tickets son datos sensibles (qué compra una familia, a veces datos fiscales y de tarjeta): no deben salir del teléfono por defecto.

## Decisiones

- **OCR en el dispositivo.** Google ML Kit Text Recognition con el modelo latino **empaquetado** en la app (no se descarga ni se manda nada), más el escáner de documentos de ML Kit (cámara con recorte automático, también importa de galería). Android solamente; en iOS la pantalla ofrece captura manual. Sin servicios en la nube por defecto; si se quisiera comparar con un modelo de visión en la nube se pregunta antes (costo, llave y privacidad).
- **El lector es código propio y probado, no una caja negra.** `src/features/receipts/`: `rows.ts` junta las líneas del OCR que están a la misma altura (descripción y precio salen como bloques separados), `parse.ts` extrae fecha, total y renglones (con tolerancia a errores típicos del OCR: O por 0, coma decimal, importe en otra fila), `chains.ts` reconoce la cadena (con orden de especificidad: Sam's y Bodega Aurrerá antes que la razón social de Walmart que también imprimen), `match.ts` empareja renglones con los artículos pendientes (palabras completas, truncadas o abreviadas; uno a uno).
- **El usuario siempre confirma.** Se muestra una pantalla de revisión: tienda, fecha, total, cada renglón (editable, se puede excluir) y el artículo de la lista que cubre. Solo se marcan solos los emparejamientos con puntuación ≥ 0.70; los de 0.50–0.70 se ofrecen ("¿Es Leche?") sin marcarse. Avisa si los renglones no suman el total (más de $1 de diferencia).
- **Qué se guarda:** `receipts` (tienda, fecha, total), `receipt_lines` (texto leído, descripción corregida, cantidad, precio, artículo ligado). **La foto no se guarda**: se borra del caché apenas termina el OCR de cada página, también si falla. El borrador entre pantallas vive en memoria. No se ofrece guardar la foto (ver Límites).
- **Historial de compras (`purchases`) escrito solo por el servidor.** Un trigger lo alimenta al palomear un artículo (`source = manual`) y otro al insertar un renglón de ticket (`source = receipt`, con tienda y precio). Una compra por producto y día (`unique (household, item_key, purchased_on)`): si se palomea a mano y luego se sube el ticket el mismo día, el ticket reemplaza a la manual (más completa) en vez de duplicarla; despalomear el mismo día retira la manual; borrar un ticket retira sus compras. `item_key` es el nombre normalizado (sin acentos, minúsculas); la misma regla está en Postgres (`item_key`) y en TypeScript (`normalizeName`), con una prueba que las compara.
- **Fecha de la compra en hora de Ciudad de México** (`America/Mexico_City`) para compras manuales; la de un ticket es la impresa en él. Documentado: otro huso horario cambia el día en que cae una compra de madrugada.
- **Precio por tienda desde el ticket:** al confirmar, para cada renglón ligado a un artículo se guarda su precio en `item_stores` con la fecha del ticket, salvo que ya haya un precio más reciente.
- **Los tickets no se editan** (solo se borran, lógicamente) y los renglones son de solo inserción: corregir significa borrar y volver a capturar. Un cliente modificado no puede cambiar totales ni reescribir el historial.
- **Evaluación con fotos reales**, no sintéticas: ver [EVALUACION_TICKETS.md](../EVALUACION_TICKETS.md). Se compara contra una línea base de regex.

## Alternativas descartadas

- **Modelo de visión en la nube** (extrae todo en un paso): mejor lectura probable, pero manda fotos de compras de la familia a un tercero, con costo y llave. Se deja como comparación opcional, solo con permiso expreso.
- **Tesseract / OCR propio en JS:** más lento en un teléfono modesto y sin el modelo afinado de ML Kit para texto impreso de tickets.
- **Guardar la foto del ticket:** exigiría un bucket privado de Storage con RLS, subida con reintentos sin conexión y retención. No aporta a lo pedido y aumenta la superficie de privacidad; se queda fuera hasta que se decida explícitamente.

## Límites

- Solo Android; el escáner de Google necesita Google Play services.
- El OCR de tickets térmicos desvaídos, doblados o con mala luz falla; el lector está pensado para que la persona corrija, no para ser infalible. Los números de la evaluación dicen cuánto.
- Un renglón de varias líneas (descripción larga partida) puede quedar como dos renglones o perder parte del nombre.
- Descuentos, promociones y devoluciones (importes negativos) no se interpretan: se ignoran.
- El emparejamiento solo conoce el vocabulario de la lista de la familia y sus abreviaturas más comunes; un artículo con otro nombre en el ticket ("Refresco" ↔ "COCA COLA") se liga a mano.
- Las compras de madrugada pueden caer en otro día si el teléfono está en otro huso horario.
