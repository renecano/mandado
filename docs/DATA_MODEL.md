# Modelo de datos

Fuente de verdad: Postgres (Supabase). Las tablas marcadas **F1** se migran en la Fase 1; el resto está diseñado aquí para que las migraciones futuras sean aditivas, pero **aún no existen**.

Convenciones: `id uuid` generado en el cliente; `created_at`/`updated_at timestamptz` (`updated_at` lo fija un trigger del servidor); borrado lógico con `deleted_at` en tablas editables; dinero en MXN como `numeric(12,2)`. En SQLite (PowerSync) los uuid son `text`, los booleanos `integer` y las fechas texto ISO 8601.

## Diagrama

```mermaid
erDiagram
  profiles ||--o{ household_members : "es miembro"
  households ||--o{ household_members : tiene
  households ||--o{ lists : tiene
  households ||--o{ invitations : emite
  lists ||--o{ items : contiene
  households ||--o{ stores : "conoce (F2)"
  items ||--o{ item_stores : "tiendas y último precio (F2)"
  stores ||--o{ item_stores : ""
  households ||--o{ store_trips : "voy a (F2)"
  items ||--o{ item_comments : "hilo (F3)"
  households ||--o{ activity_log : "historial (F3)"
  households ||--o{ receipts : "tickets (F4)"
  receipts ||--o{ receipt_lines : ""
  receipt_lines ||--o| purchases : "genera (F4)"
  purchases ||--o{ restock_predictions : "alimenta (F5)"
  profeco_reference_prices }o--o{ items : "referencia (F5)"
```

## Fase 1 (migradas)

### `profiles` (F1)

| Columna                | Tipo        | Notas                             |
| ---------------------- | ----------- | --------------------------------- |
| id                     | uuid PK     | = `auth.users.id`                 |
| display_name           | text        | 1–40 caracteres                   |
| avatar_color           | text        | uno de la paleta fija (`#RRGGBB`) |
| created_at, updated_at | timestamptz |                                   |

El avatar es la inicial de `display_name` sobre `avatar_color`; no hay imágenes.

### `households` (F1)

`id`, `name` (1–60), `created_by` → profiles, `created_at`, `updated_at`.

### `household_members` (F1)

`id`, `household_id`, `user_id`, `role` (`owner` | `member`), `joined_at`. Único `(household_id, user_id)`. Cada hogar mantiene al menos un owner (trigger).

### `lists` (F1)

`id`, `household_id`, `name` (1–60), `created_at`, `updated_at`, `deleted_at`.

### `items` (F1)

| Columna                            | Tipo              | Notas                                                                                                                           |
| ---------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| id                                 | uuid PK           |                                                                                                                                 |
| list_id                            | uuid              | → lists                                                                                                                         |
| household_id                       | uuid              | desnormalizado desde la lista; permite a RLS y a Sync Streams filtrar sin joins. Un trigger lo fuerza a coincidir con la lista. |
| name                               | text              | 1–120                                                                                                                           |
| quantity                           | numeric(10,3)     | > 0                                                                                                                             |
| unit                               | text              | `pieza`, `kg`, `g`, `l`, `ml`, `paquete`, `caja`                                                                                |
| category                           | text              | ver catálogo de categorías                                                                                                      |
| note                               | text              | ≤ 280                                                                                                                           |
| status                             | text              | `pending` \| `bought`                                                                                                           |
| added_by                           | uuid              | → profiles                                                                                                                      |
| bought_by, bought_at               | uuid, timestamptz | solo con `status = 'bought'`                                                                                                    |
| created_at, updated_at, deleted_at | timestamptz       |                                                                                                                                 |
| deleted_by                         | uuid              | quién borró; lo fija el servidor. Solo esa persona puede deshacer (RPC `restore_item`). No se guarda en el SQLite local.        |

Reglas de conflicto: [ADR 0003](adr/0003-conflictos.md).

### `invitations` (F1)

`id`, `household_id`, `code` (6 caracteres, alfabeto sin ambiguos `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, único entre las vigentes), `created_by`, `created_at`, `expires_at` (= creación + 7 días), `revoked_at`. Una invitación es válida si no está revocada ni expirada; puede usarse por varias personas hasta que expire o se revoque (pensado para una familia). Enlace: `mandado://invite/CODE`.

### `quantity_increments` (F1)

Registro de sumas aplicadas (`op_id` uuid PK, `item_id`, `user_id`, `delta` > 0, `applied_at`). Da idempotencia a la RPC `increment_item_quantity`: un reintento con el mismo `op_id` no suma dos veces. Sin permisos para el cliente y fuera de la publicación de PowerSync. Ver [ADR 0003](adr/0003-conflictos.md).

### `invitation_uses` (F1)

Quién se unió con cada invitación (`invitation_id`, `user_id`, `joined_at`; PK por par). La escribe `accept_invitation` y la lee el owner con la RPC `list_invitations`, que devuelve las vigentes y las revocadas o vencidas que alguien usó. Sin acceso directo desde el cliente.

## Catálogo semilla (no es tabla)

`src/features/items/catalog.ts` contiene ~200 productos comunes en México con categoría y unidad por defecto. **Lo curó el proyecto a mano** a partir del conocimiento del autor sobre compras de despensa en México; no proviene de una fuente oficial ni de un conjunto de datos externo, no está validado contra ninguna tienda y no refleja marcas ni presentaciones. Se usa para autocompletar; el usuario siempre puede escribir un nombre libre. Categorías: Frutas y verduras, Carnes y pescados, Lácteos y huevo, Panadería y tortillas, Despensa, Abarrotes y enlatados, Bebidas, Botanas y dulces, Congelados, Limpieza, Higiene y farmacia, Bebés y mascotas, Otros.

## Fase 2 (migradas)

Decisiones y límites en [ADR 0005](adr/0005-tiendas-precios-avisos.md).

### `stores` (F2)

| Columna                                        | Tipo      | Notas                                                             |
| ---------------------------------------------- | --------- | ----------------------------------------------------------------- |
| id                                             | uuid PK   |                                                                   |
| household_id                                   | uuid null | null = catálogo común (11 tiendas, solo lo escribe una migración) |
| slug                                           | text null | solo en el catálogo (`costco`, `sams-club`, …)                    |
| name                                           | text      | 1–40 caracteres; único por hogar sin importar mayúsculas          |
| kind                                           | text      | `supermercado`, `club`, `mercado`, `tienda`, `conveniencia`       |
| created_by, created_at, updated_at, deleted_at |           |                                                                   |

### `item_stores` (F2)

Una fila por (artículo, tienda). `id` determinista (XOR de los dos uuid).

| Columna                            | Tipo               | Notas                                                                  |
| ---------------------------------- | ------------------ | ---------------------------------------------------------------------- |
| item_id, store_id                  | uuid               | únicos juntos; inmutables                                              |
| household_id                       | uuid               | lo fija el trigger desde el artículo                                   |
| price                              | numeric(10,2) null | MXN por la unidad del artículo; 0 ≤ precio < 1,000,000                 |
| price_date                         | date null          | día en que se vio; `price` y `price_date` van juntos (ambos o ninguno) |
| price_by                           | uuid null          | lo fija el servidor                                                    |
| created_at, updated_at, deleted_at |                    |                                                                        |

### `store_trips` (F2)

"Ana va a Costco". `user_id` siempre es quien hace la petición; solo se puede terminar (`ended_at`).

### `notification_prefs` (F2)

`id` = id de la persona. `items_added`, `store_trips`, `comments` (boolean, por defecto `true`). Sin fila todo está activado.

### Internas del reparto de avisos (F2, no se sincronizan ni se exponen)

`push_tokens(token, user_id, platform)`, `notification_outbox(kind, group_key, household_id, actor_id, item_id, comment_id, store_id, quiet_seconds, claimed_at, attempts)` y `push_receipts(ticket_id, token)`. Solo las RPC `register_push_token` / `unregister_push_token` son accesibles para el cliente.

## Fases posteriores (diseño, sin migrar)

### Fase 3 — conversación e historial (migrada)

#### `item_comments` (F3)

| Columna                | Tipo        | Notas                                                              |
| ---------------------- | ----------- | ------------------------------------------------------------------ |
| id                     | uuid PK     | generado en el cliente                                             |
| item_id                | uuid        | FK a `items` (se borra con el artículo)                            |
| household_id           | uuid        | lo fija el trigger a partir del artículo (el cliente no decide)    |
| author_id              | uuid        | por defecto `auth.uid()`; la RLS exige que sea quien sube          |
| body                   | text        | 1–1000 caracteres tras recortar espacios                           |
| created_at, updated_at | timestamptz |                                                                    |
| deleted_at             | timestamptz | borrado lógico; solo quien escribió lo pone y no se puede deshacer |

Solo se agrega y se borra: el permiso de columna sobre `update` es únicamente `deleted_at`, así que el texto no se edita (un trigger lo exige también por si cambian los permisos). Sin hilos anidados: es una conversación plana por artículo.

#### `activity_log` (F3)

`id`, `household_id`, `actor_id` (nulo si la persona eliminó su cuenta), `kind` (`item_added`, `item_bought`, `item_deleted`, `item_restored`, `comment_added`, `store_trip`), `item_id`/`item_name`, `store_id`/`store_name` (nombres al momento del hecho) y `created_at`.

**Solo lo escriben triggers del servidor** (`SECURITY DEFINER`, la función `log_activity` no es ejecutable por el cliente). El cliente tiene `select` y nada más: no hay `insert`, `update` ni `delete`, y la tabla no está en `UPLOADABLE_TABLES`. La autoría sale de `added_by`, `bought_by`, `deleted_by`, `author_id` y `user_id`, que a su vez salen de `auth.uid()`, no del cuerpo de la petición. Se conservan 90 días (`purge_activity`, diario con pg_cron).

Limpiar lo ya comprado no se anota como "borró": la compra ya quedó registrada.

### Fase 4 — tickets y compras (migrada)

- **`receipts`**: `household_id`, `store_id` (o `store_text` si la tienda no es conocida), `purchased_on`, `total`, `source` (`scan`/`manual`), `created_by` (el servidor lo fija a `auth.uid()`), `deleted_at`. Se inserta y se borra (lógico); el total, la fecha y la tienda no se editan. **No guarda la foto.**
- **`receipt_lines`**: `receipt_id`, `household_id` (lo fija el trigger desde el ticket), `position`, `raw_text`, `description`, `quantity`, `unit_price`, `line_total`, `matched_item_id`. Solo inserción: sin permisos de update ni delete.
- **`purchases`**: historial de compras por producto, **solo lo escriben triggers** (el cliente tiene `select` y nada más). `item_key` = nombre normalizado (`public.item_key`, igual a `normalizeName` en TypeScript), `item_name`, `store_id`, `quantity`, `unit_price`, `purchased_on`, `source` (`manual`/`receipt`), `receipt_id`, `deleted_at`. Única por (hogar, producto, día): el ticket reemplaza a la compra manual del mismo día; despalomear el mismo día retira la manual; borrar el ticket retira sus compras. Fecha de las compras manuales en hora de Ciudad de México.
- El historial de actividad suma `receipt_added`.

### Fase 5 — sugerencias de recompra (migrada)

- **`restock_dismissals`**: `household_id`, `item_name`, `item_key` (el servidor la calcula con `public.item_key`), `dismissed_by` (= `auth.uid()`), `dismissed_on` (el servidor lo fija, hora de Ciudad de México). Solo inserción; se purgan a los 120 días.
- Las **predicciones no se guardan**: se calculan en el teléfono a partir de `purchases` (ver [EVALUACION_PREDICCIONES.md](EVALUACION_PREDICCIONES.md)). Las tablas `restock_predictions` y `prediction_backtests` del diseño original no existen.
- `profeco_reference_prices`: **no existe** (los datos de Profeco no se pudieron verificar; ver [DATOS_EXTERNOS.md](DATOS_EXTERNOS.md)).

### Diseño original de la Fase 5 (referencia)

- `restock_predictions(id, household_id, catalog_key, predicted_at, predicted_next_date, method, interval_days, model_version)`
- `prediction_backtests(id, run_at, method, baseline, horizon_days, mae_days, n_items)`
- `profeco_reference_prices(id, product, brand, presentation, store_chain, price_mxn, observed_on, source_url)` — importado de "Quién es Quién en los Precios" (Profeco), con su fecha de corte y licencia; se documentará la fuente exacta al implementarse.
