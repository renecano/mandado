# ADR 0003 — Política de conflictos

- Estado: aceptada (implementación y tests en el bloque "conflictos")
- Fecha: 2026-12-11

## Contexto

Con escritura offline (ADR 0002), dos dispositivos pueden modificar el mismo artículo antes de verse. PowerSync sube cada escritura local a Supabase en el orden en que cada dispositivo la hizo y, entre dispositivos, **en el orden de llegada al servidor**. Postgres es la fuente de verdad; todo lo que se decide aquí se aplica en Postgres (triggers), de modo que cualquier cliente, incluido un script headless, recibe la misma resolución.

## Principios

1. **Orden de llegada al servidor, no relojes de los teléfonos.** Los relojes de los dispositivos pueden estar desfasados o manipulados. `updated_at` lo escribe el servidor (`now()`).
2. **Granularidad por campo.** PowerSync sube solo las columnas modificadas en un `UPDATE` (PATCH). Editar `nota` en A y `cantidad` en B no se pisan.
3. **Nada se pierde en silencio** cuando el resultado es ambiguo: ante la duda se conserva el dato y la atribución más antigua.
4. **Soft-delete es terminal.** Los artículos se borran con `deleted_at`.

## Casos

### 1. Dos personas palomean el mismo artículo sin conexión

Ambas suben `status: pending → bought`.

- **Política:** gana la primera en llegar. El artículo queda `bought`, con `bought_by` y `bought_at` de la primera. La segunda es idempotente: no cambia la atribución.
- **Por qué:** el estado final deseado es el mismo en ambos casos ("comprado"); lo único en disputa es la atribución y la primera es la más defendible. Evita que la hora de compra "salte" cuando el segundo teléfono reconecta.
- **Despalomear:** `bought → pending` limpia `bought_by` y `bought_at`. Si dos dispositivos se contradicen (uno palomea, otro despalomea), gana el último en llegar (estado del campo `status`).
- **Implementación:** trigger `BEFORE UPDATE` en `items`.

### 2. Uno edita mientras otro borra

- **Política:** el borrado gana. Una vez que `deleted_at` tiene valor, cualquier `UPDATE` posterior se descarta (el trigger conserva la fila tal cual). Si la edición llega antes que el borrado, se aplica y luego el borrado la sigue; el resultado es el mismo: artículo borrado.
- **Por qué:** quien borra expresa una intención más fuerte que quien corrige un detalle; resucitar un artículo en silencio sería sorprendente ("ya lo había borrado"). La fila se conserva (borrado lógico), así que nada es irrecuperable a nivel de datos.
- **Límite conocido:** en la Fase 1 no hay "deshacer borrado" tras sincronizar. El usuario puede volver a agregar el artículo. Se reevalúa en la Fase 3 con el historial.

### 3. Dos editan la cantidad a la vez

Hay dos intenciones distintas y se tratan distinto.

#### 3a. Edición explícita ("que sean 5")

Escribir la cantidad, bajarla con «−» o cambiar la unidad junto con ella.

- **Política:** último en llegar gana el valor de `quantity` (por campo, ver principio 2).
- **Por qué:** si A y B cambian 2 → 3 a la vez, sumar daría 4, que ninguno quiso. El valor absoluto es lo que cada persona vio y confirmó en pantalla.

#### 3b. Suma ("agrega 1 más")

"Sumar cantidad" en el aviso de duplicado, o subir la cantidad solo con «+».

- **Política:** las sumas se conservan todas. Se sube el **delta**, no el valor: la RPC `increment_item_quantity(item_id, delta, op_id)` hace `quantity = quantity + delta` con la fila bloqueada. Si A suma 1 y B suma 3 sin conexión sobre un 2, el resultado es 6 en cualquier orden.
- **Cómo viaja en la cola:** la tabla local `items` usa `trackMetadata` de PowerSync. La suma es un `UPDATE` local normal (la UI ve el nuevo valor de inmediato) que además escribe `_metadata = {op: "increment", delta, opId}`. El uploader, al ver la marca, llama a la RPC e ignora el valor absoluto. Una marca ilegible se descarta: nunca se sube como valor absoluto.
- **Sin sumas dobles:** `op_id` queda registrado en `quantity_increments`; reintentar tras perder la respuesta no vuelve a sumar.
- **Mezcla de suma y edición explícita:** se aplican en orden de llegada. Editar a 10 y luego sumar 1 da 11; sumar 1 y luego editar a 10 da 10.
- **Edición desde el formulario:** se compara con los valores que había al abrirlo y solo se guardan los campos que la persona cambió, para no revertir sumas ajenas que llegaron mientras tanto.

**Alternativas descartadas:** relojes del cliente (desfase); CRDT de contador (complejidad desproporcionada); una tabla de "operaciones de suma" solo-inserción en el cliente (obliga a mantener a mano el valor optimista y a sincronizar otra tabla, cuando PowerSync ya permite marcar la operación).

## Tests

- **pgTAP** (`supabase/tests/005_conflicts`, `007_increments`): los escenarios contra Postgres real, en ambos órdenes de llegada.
- **Dos clientes** (`src/data/__tests__/conflicts.node-test.ts`): dos bases SQLite reales del SDK de PowerSync, sin conexión, cuyas colas se aplican en distinto orden a un modelo del servidor en memoria. El modelo imita los triggers; la fuente de verdad son las pruebas pgTAP.
- **Integración** (`integration/api.itest.ts`, en CI): la cola SQLite real sube con el uploader de la app a PostgREST y Postgres locales.
- **Evidencia medida** (`npm run bench:offline`): la prueba offline compara el estado final de dos clientes reales contra servicios reales.

## Consecuencias

- Las reglas viven en Postgres: un cambio de política requiere migración y pruebas pgTAP.
- El servidor debe permitir que un cliente suba un `UPDATE` que no cambia nada (el trigger lo reduce a no-op) sin error, para que la cola de PowerSync no se bloquee.
