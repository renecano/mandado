# ADR 0006 — Comentarios por artículo e historial de actividad (Fase 3)

- Estado: aceptada
- Fecha: 2026-12-16

## Contexto

Quien compra necesita preguntar "¿la de 6 o la de 12?" sin salir de la lista, y el hogar quiere ver quién hizo qué. Debe funcionar sin conexión y el historial no debe poder falsificarse desde un teléfono modificado.

## Decisiones

- **Comentarios planos, sin respuestas anidadas.** Una conversación por artículo basta para una lista de súper; los hilos anidados complican la pantalla sin aportar. Solo se agregan y se borran (borrado lógico, solo el propio, irreversible). **No se editan**: evita que el texto cambie después de que alguien ya recibió el aviso. El permiso de columna `update(deleted_at)` y un trigger lo imponen por separado.
- **Escritura directa con RLS, como el resto.** El comentario se guarda en el SQLite local y PowerSync lo sube; sin conexión aparece de inmediato y sube al reconectar. `household_id` lo fija un trigger a partir del artículo: un cliente no puede colar un comentario en un hogar ajeno aunque mande otro id.
- **El historial lo escriben solo triggers.** `activity_log` no tiene permisos de escritura para `authenticated` y su función de escritura (`log_activity`) no es ejecutable por el cliente. La autoría sale de columnas que el servidor ya fija con `auth.uid()` (`added_by`, `bought_by`, `deleted_by`, `author_id`, `user_id`), no del cuerpo de la petición. Guarda el nombre del artículo/tienda al momento del hecho, para que siga siendo legible tras renombrar o borrar.
- **Qué se anota:** agregar, comprar, borrar (solo si seguía pendiente: limpiar lo ya comprado no es "borrar"), recuperar, comentar y "voy a una tienda". No se anotan ediciones de nombre o cantidad ni cambios de precio: serían ruido y el precio ya lleva su propia fecha.
- **Retención de 90 días**, para acotar lo que se sincroniza al teléfono. Una persona que elimina su cuenta deja renglones con autor nulo ("Alguien"), no desaparecen del historial del hogar.
- **Avisos de comentarios.** Reciben aviso quienes participan en el hilo: quien agregó el artículo y quienes ya comentaron (con comentarios vigentes), nunca quien comenta, y solo con la preferencia `comments` activa. Los comentarios seguidos de la misma persona en el mismo artículo se juntan (20 s sin nuevos). Si el comentario se borra antes de enviarse, no se avisa. Tocar el aviso abre el hilo.

## Límites

- Quien se suma al hilo después de un comentario no recibe lo anterior (solo los siguientes).
- Un comentario ya enviado por push no se retira del teléfono ajeno si se borra después.
- El historial es una bitácora de eventos, no un respaldo: no permite deshacer desde ahí.
- No hay menciones (@) ni adjuntos.
