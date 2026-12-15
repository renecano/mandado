# Datos: qué se guarda, dónde, cuánto tiempo y qué pasa al borrar la cuenta

Mandado es un proyecto personal que usa la familia con APKs instalados a mano; no se publica en tiendas y por eso **no tiene aviso de privacidad público** (ver «Qué faltaría para publicarla» en el [README](../README.md)). Este documento es el inventario técnico de lo que la app guarda, para que la decisión de no publicar sea explícita y no un olvido.

## Dónde viven los datos

- **Supabase** (Postgres, proyecto `mandado-dev`, región us-east-1): todas las tablas de abajo, más el correo y la sesión en `auth.users`.
- **PowerSync Cloud** (plan gratuito): copia transitoria de lo que cada persona puede ver, para sincronizar; no es una fuente de verdad aparte.
- **Teléfono**: base SQLite local con lo del hogar de la persona. Se borra al cerrar sesión o borrar la cuenta.
- **Resend**: envía el correo con el código de acceso desde `no-reply@mail.renecano.com`; guarda registros de envío según su propia política.
- **Firebase Cloud Messaging**: transporta los avisos push (token del teléfono y texto del aviso).
- **Reconocimiento de tickets**: en el teléfono (ML Kit con modelo empaquetado). La foto no sale del teléfono y se borra al terminar de leerla.

## Inventario

| Dato                                      | Tabla / lugar                                 | Quién lo ve / cuánto se conserva           | Se borra con la cuenta                                                   |
| ----------------------------------------- | --------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------ |
| Correo                                    | `auth.users` (Supabase)                       | Nadie más (el nombre visible es otro dato) | Sí                                                                       |
| Nombre visible, color                     | `profiles`                                    | Personas de sus hogares                    | Sí                                                                       |
| Pertenencia a hogares                     | `household_members`                           | Personas del hogar                         | Sí                                                                       |
| Listas, artículos, notas                  | `lists`, `items`                              | Hogar                                      | El hogar se borra si era la única persona; si no, se queda **sin autor** |
| Comentarios                               | `item_comments`                               | Hogar                                      | Idem (sin autor)                                                         |
| Tiendas propias, precios                  | `stores`, `item_stores`                       | Hogar                                      | Idem (sin autor del precio)                                              |
| Tickets (fecha, tienda, total, renglones) | `receipts`, `receipt_lines`                   | Hogar                                      | Idem (sin autor). **No se guarda la foto.**                              |
| Historial de compras                      | `purchases` (lo escribe el servidor)          | Hogar                                      | Sigue al hogar                                                           |
| Historial de actividad                    | `activity_log`                                | Hogar; se purga a los 90 días              | Pierde el nombre de la persona                                           |
| Viajes "voy a"                            | `store_trips`                                 | Hogar                                      | Sí                                                                       |
| Descartes de sugerencias                  | `restock_dismissals`                          | Hogar; se purgan a los 120 días            | Sí                                                                       |
| Cola de avisos y acuses push              | `notification_outbox`, `push_receipts`        | Solo el servidor; 7 y 2 días               | Sí (por cascada) / se purgan solos                                       |
| Token de avisos                           | `push_tokens`                                 | Solo el servidor                           | Sí                                                                       |
| Preferencias de avisos                    | `notification_prefs`                          | La persona                                 | Sí                                                                       |
| Base local (SQLite)                       | Teléfono                                      | La persona                                 | Se borra del teléfono al cerrar sesión o borrar la cuenta                |
| Foto del ticket                           | Solo en memoria/archivo temporal del teléfono | La persona                                 | Se borra siempre al terminar de leerla                                   |

## Borrar la cuenta (`delete_my_account`)

RPC `SECURITY DEFINER` (migración 15). Pasos, todos en una sola transacción:

1. Para cada hogar de la persona: si no hay nadie más, se **borra el hogar** completo (cascada). Si hay más gente y era la única owner, **pasa a owner** quien lleva más tiempo (`joined_at`).
2. Se borra la fila de `auth.users`: cascada a perfil, membresías, tokens, preferencias, "voy a", descartes y usos de invitación; `SET NULL` en la autoría de lo que se queda (artículos, comentarios, tickets, precios, invitaciones, actividad, compras).
3. La app cierra sesión y borra la base local.

**Decisión (modificable):** lo que se agregó en un hogar compartido se queda sin nombre en vez de borrarse, porque borrar la lista y los tickets de toda la familia por la salida de una persona causa más daño que conservarlos anónimos. Lo contrario (borrar todo lo que escribió) es posible pero rompería comentarios y compras de otras personas.

Para que esto fuera posible se quitó `NOT NULL` y se cambió a `ON DELETE SET NULL` en las llaves a `profiles` de `households`, `invitations`, `items`, `item_comments` y `receipts`, y la restricción `items_bought_consistent` ya no exige `bought_by` (un artículo comprado por una cuenta borrada sigue comprado). Los _triggers_ de guarda dejan pasar esos cambios solo mientras `mandado.erasing = 'on'`, algo que solo fija la función; un cliente no puede (lo comprueba pgTAP 015).

## Límites

- Sin conexión no se puede borrar la cuenta: la pantalla lo dice y el botón queda apagado.
- Las copias de seguridad del proveedor pueden conservar datos un tiempo.
- Los registros de correo del proveedor de envío (Resend) siguen su propia política de retención.
- Si dos teléfonos tenían cambios sin subir de la cuenta borrada, se pierden.
- No hay exportación de datos.
- La retención de 90 y 120 días la aplica un trabajo programado (`pg_cron`) del servidor; el resto de los datos se conserva mientras exista la cuenta o el hogar.
