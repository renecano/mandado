# Privacidad: qué datos hay, dónde y qué pasa al borrar la cuenta

El texto para las personas usuarias está en [`web/mandado/privacidad/index.html`](../web/mandado/privacidad/index.html) (se publica en renecano.com, ver [PUBLICAR_WEB.md](PUBLICAR_WEB.md)). Este documento es el inventario técnico que lo respalda; una prueba (`webFiles.node-test.ts`) revisa que el aviso mencione cada tipo de dato y proveedor.

## Inventario

| Dato                                      | Tabla / lugar                                 | Quién lo ve                                | Se borra con la cuenta                                                   |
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
- No hay exportación de datos todavía (derecho de acceso se atiende por correo).
