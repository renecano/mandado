# ADR 0005 — Tiendas, precios y avisos push (Fase 2)

- Estado: aceptada
- Fecha: 2026-12-15

## Contexto

La Fase 2 agrega: tiendas por artículo con su último precio, la vista "Voy a [tienda]" con total estimado, y avisos push agrupados que nunca llegan a quien hizo el cambio. Debe seguir el mismo estándar que la Fase 1: funciona sin conexión, Postgres es la fuente de verdad, RLS probada y reglas de sincronización consistentes con RLS.

## Datos

| Tabla                                                 | Qué guarda                                                                                               | Quién escribe                                                       |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `stores`                                              | Catálogo común (11 tiendas, `household_id` nulo) y tiendas propias de cada hogar                         | Catálogo: solo migraciones. Propias: miembros, con RLS              |
| `item_stores`                                         | Una fila por (artículo, tienda) con `price` (MXN, por la unidad del artículo), `price_date` y `price_by` | Miembros; `price_by` y `household_id` los fija un trigger           |
| `store_trips`                                         | "Ana va a Costco"                                                                                        | Miembros, solo a nombre propio; solo se puede terminar (`ended_at`) |
| `notification_prefs`                                  | 3 interruptores por persona (artículos, "voy a", comentarios)                                            | La propia persona                                                   |
| `push_tokens`, `notification_outbox`, `push_receipts` | Reparto de avisos                                                                                        | Solo servidor (sin permisos para el cliente; no se sincronizan)     |

Decisiones de diseño:

- **Un precio por (artículo, tienda), el último.** El historial de precios llega en la Fase 4, de los tickets (`receipt_lines`); duplicarlo aquí no aporta. Cada precio lleva su fecha y la pantalla avisa cuando tiene más de 90 días.
- **El precio es por la unidad del artículo** (por kg si el artículo está en kg). El total estimado es cantidad × precio. No convierte entre unidades: si cambias la unidad de un artículo, revisa su precio. Se dice en la pantalla del precio ("Precio por kg").
- **El id de `item_stores` es determinista** (XOR de los uuid del artículo y de la tienda). Dos teléfonos que ligan lo mismo sin conexión producen la misma fila; al subir, la segunda se mezcla (`INSERT … ON CONFLICT (id) DO UPDATE`) en lugar de chocar con la restricción de unicidad o descartarse y perder el precio. Para eso la subida necesita permiso de columna sobre `id`, `item_id`, `store_id` y `household_id`; un trigger impide que esas columnas cambien de verdad.
- **Conflictos de precio:** gana la última escritura que llega al servidor (el mismo criterio de ADR 0003). El precio y su fecha viajan juntos y la base exige que estén ambos o ninguno. `price_by` lo pone el servidor.
- **Aislamiento entre hogares:** una FK no mira RLS, así que un miembro podría ligar la tienda propia de otro hogar si adivinara su uuid. Los triggers `item_stores_guard` y `store_trips_guard` lo impiden (`store_usable_in`), y hay una prueba pgTAP.
- **Borrado lógico** en `stores` e `item_stores`, como en el resto del modelo.

## Avisos push

Flujo de punta a punta:

1. Un trigger de `items` (alta) o de `store_trips` (alta) escribe un evento en `notification_outbox`. Las altas de artículos se agrupan por (hogar, autor) y esperan 60 s sin nuevas altas; las de "voy a" salen de inmediato y no se repiten si la misma persona avisa de la misma tienda en menos de 10 minutos.
2. `pg_cron` ejecuta `dispatch_notifications()` cada 30 s. Si hay algo vencido (o recibos por revisar) llama por `pg_net` a la Edge Function `send-notifications`. La URL y la llave de la función viven en Vault (se cargan una vez, ver SETUP), no en el repo.
3. La función llama a `claim_notifications()`, que **decide todo en SQL**: grupos vencidos (60 s sin eventos nuevos, o 5 min de espera máxima), destinatarios (miembros actuales del hogar, nunca el autor, con la preferencia activa; sin fila de preferencias = activo) y un renglón por token. Los artículos borrados antes de mandarse no se anuncian. Se reclaman con `FOR UPDATE SKIP LOCKED`.
4. La función arma los textos (`supabase/functions/_shared/push.ts`, lógica pura probada), manda lotes de hasta 100 al Expo Push Service y guarda los tickets. Un ticket con `DeviceNotRegistered` elimina el token al momento; 15 min después se revisan los recibos y se eliminan los que Expo reporta como muertos.
5. Si Expo no responde, los eventos cuyo aviso no llegó a nadie vuelven a la bandeja (hasta 5 intentos). Si ya llegó a algunos destinatarios no se repite, para no duplicar.

Por qué así y no otra cosa:

- **Reglas de reparto en SQL y no en la función:** se prueban con pgTAP sobre las mismas tablas y RLS, y no dependen de que la función esté desplegada.
- **Bandeja + cron en lugar de un webhook por inserción:** un webhook por cada alta mandaría un aviso por artículo; agrupar exige una ventana, y la ventana exige un lugar donde esperar. La bandeja es ese lugar y además sobrevive a reinicios.
- **La función acepta la llave anónima (pública):** cualquiera con ella puede invocarla, pero solo reparte lo que ya venció y lo que ya está en la bandeja, que solo escriben los triggers. No hay ruta para mandar un aviso arbitrario.
- **Sin cambio de token por cuenta en el mismo teléfono:** `register_push_token` reasigna el token a la cuenta que acaba de entrar, así la anterior deja de recibir avisos en ese teléfono.

## Límites conocidos

- **Latencia de los avisos de artículos:** 60 s de ventana + hasta 30 s del cron (≈ 60–90 s). Se mide al final del proyecto con el teléfono (ver RESULTS).
- **Entrega "a lo más una vez" ante caídas:** si la función muere después de reclamar y antes de mandar, esos eventos no se reintentan automáticamente. Un fallo de Expo sí se reintenta.
- **Cerrar sesión sin red** deja el token en la cuenta hasta que otra cuenta entre en ese teléfono o Expo lo dé de baja; mientras tanto, esa cuenta seguiría recibiendo avisos allí.
- **El contenido del aviso** (nombre del hogar, de quien agregó y de los artículos) pasa por Expo y Google (FCM). Es el mismo tipo de dato que cualquier app de listas compartidas; las fotos de tickets (Fase 4) no pasan por aquí.
- **Plan gratuito:** `pg_cron` cada 30 s consulta una tabla pequeña y solo invoca la función cuando hay algo vencido.
