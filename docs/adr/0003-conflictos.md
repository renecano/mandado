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

- **Política:** último en llegar gana el valor de `quantity` (por campo, ver principio 2). No se suman deltas.
- **Por qué:** si A y B cambian 2 → 3 a la vez, sumar daría 4, que ninguno quiso. El valor absoluto es lo que cada persona vio y confirmó en pantalla.
- **Alternativas descartadas:** relojes del cliente (desfase), CRDT de contador (ambigüedad de intención, complejidad desproporcionada para una lista familiar).
- **Mitigación en la UI:** "sumar cantidad" desde el aviso de duplicados calcula con el valor local; si otra persona hizo lo mismo sin conexión, una de las dos sumas se pierde. Está documentado como límite.

## Tests

- **pgTAP** (`supabase/tests/`): los tres escenarios contra Postgres real, aplicando las actualizaciones en ambos órdenes de llegada.
- **Jest** (`src/lib/__tests__`): simulación de dos clientes con una cola de operaciones local y un servidor en memoria que implementa la misma política; verifica convergencia y que el orden de reconexión produce el resultado documentado.
- **Evidencia medida** (fin de fase): la prueba offline compara el estado final de dos clientes reales.

## Consecuencias

- Las reglas viven en Postgres: un cambio de política requiere migración y pruebas pgTAP.
- El servidor debe permitir que un cliente suba un `UPDATE` que no cambia nada (el trigger lo reduce a no-op) sin error, para que la cola de PowerSync no se bloquee.
