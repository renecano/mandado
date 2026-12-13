# ADR 0002 — Sincronización y funcionamiento offline

- Estado: aceptada
- Fecha: 2026-12-11

## Contexto

Las familias compran dentro de tiendas con señal intermitente (Costco, Sam's, bodegas). La lista debe leerse y editarse sin conexión, y converger cuando vuelva la red. Varias personas editan la misma lista.

Requisitos: funciona en Expo con development build; plan gratuito suficiente para un proyecto personal; reglas de acceso consistentes con las RLS de Supabase.

## Verificación en documentación (2026-12-11)

Hecho contra la documentación y el registro de npm vigentes:

- **Expo.** `expo@latest` = 58.1.2 con `react-native` 0.88.2 y `react` 19.3.0.
- **PowerSync React Native.** `@powersync/react-native@2.4.4`. Su doc de instalación indica `npx expo install @powersync/react-native @op-engineering/op-sqlite`; `op-sqlite` se instala aparte "porque React Native solo autolinkea dependencias directas". Peer dependency: `@op-engineering/op-sqlite >=17.1.0 <19.0.0`. El último `op-sqlite` publicado es 19.0.7, que **queda fuera del rango**; se fija la 18.2.5 (la última 18.x).
- **Expo Go.** El adaptador nativo no corre en Expo Go (existe `@powersync/adapter-sql-js`, más lento y sin persistencia fiable). No es un problema: el proyecto ya exige development build.
- **Reglas de sync.** La doc actual describe **Sync Streams** (YAML con consultas tipo SQL, `auth.user_id()`, suscripciones por cliente) como mecanismo vigente; el término antiguo es "Sync Rules".
- **Plan gratuito** (powersync.com/pricing y docs de billing): 2 GB sincronizados/mes, 500 MB alojados, 50 conexiones concurrentes pico, 2 instancias. Más de 50 conexiones reciben HTTP 429. Una instancia gratuita sin despliegues ni clientes por más de 7 días se desaprovisiona. Es plan de "límites suaves"; el exceso se factura en planes de pago.
- **Autenticación.** PowerSync valida el JWT de Supabase Auth; el conector de la app entrega el token y sube las escrituras locales a Supabase.

No verificado todavía (se comprobará durante el bloque de sync, con build real): que `op-sqlite` 18.2.5 compile sin parches con React Native 0.88 en EAS Build. Si no compilara, es un bloqueador y se detiene el trabajo para decidir con el usuario antes de cambiar de opción.

## Opciones

### A. PowerSync + SQLite local (elegida)

- SQLite en el dispositivo; la UI lee y escribe siempre local (lecturas reactivas con `useQuery`).
- Las escrituras caen en una cola local (`ps_crud`) y un conector las sube a Supabase cuando hay red; el servicio de PowerSync replica Postgres (WAL) y transmite cambios a los clientes autorizados por Sync Streams.
- Indicadores de conexión y de cambios pendientes: `db.currentStatus` (`connected`, `hasSynced`, `dataFlowStatus`) y conteo de la cola `ps_crud`.
- Pro: resuelve de fábrica la cola, el reintento, la sincronización parcial por usuario y el orden. Plan gratuito suficiente. SDK mantenido por el proveedor, con integración documentada para Supabase.
- Contra: servicio adicional del que se depende (una cuenta y una instancia más); consultas del cliente en SQL local (esquema del cliente separado del de Postgres); límite de 50 conexiones y desaprovisionamiento por inactividad en el plan gratuito.

### B. WatermelonDB

- Base local reactiva sobre SQLite, madura. Define un protocolo `pull`/`push` que **el proyecto debe implementar en su backend** (marcas de tiempo, tombstones, resolución).
- En Expo requiere plugins de configuración de la comunidad (los encontrados apuntan a SDK 49–52; no se verificó un plugin mantenido para SDK 58).
- Pro: sin servicio adicional. Contra: se programa y se prueba el protocolo de sync completo (más riesgo y más código), sin canal en tiempo real incluido.

### C. Solo Supabase Realtime + caché

- Realtime da cambios en vivo, pero no una cola de escrituras offline: habría que construir cola, reintentos, reconciliación y almacenamiento de lectura offline a mano (por ejemplo con una caché persistida de React Query).
- Pro: cero servicios nuevos. Contra: el requisito central (editar sin conexión y converger sin pérdidas) quedaría para código propio; es la opción con más riesgo de pérdida de datos.

## Decisión

Opción A. Es la única que cubre offline-first real sin que el proyecto escriba su propio protocolo de convergencia, y su plan gratuito (50 conexiones, 2 GB/mes) cubre con holgura el uso de una familia y las pruebas de la fase.

## Consecuencias

- Hay dos esquemas: Postgres (fuente de verdad, RLS) y el esquema de cliente de PowerSync (SQLite). Se mantienen coherentes con tests.
- **Las reglas de Sync Streams deben coincidir con las RLS.** Postgres RLS protege las escrituras (la cola se sube con el JWT del usuario vía PostgREST, así que RLS aplica); Sync Streams protege las lecturas hacia el dispositivo. Un test en pgTAP/CI compara la pertenencia al hogar usada por ambos.
- Las columnas de PowerSync no incluyen `id` (lo crea el SDK, tipo `text`); los ids son UUID generados en el cliente.
- Los booleanos viajan como entero y las fechas como texto ISO 8601.
- Resolución de conflictos: ver [ADR 0003](0003-conflictos.md).
- El plan gratuito desaprovisiona la instancia tras 7 días sin actividad: se documenta en el README y en el procedimiento de prueba.
- Tamaño del bundle y de build: `op-sqlite` añade código nativo; ya se asume development build.

## Transporte del sync: WebSocket (2026-12-13)

**Síntoma.** En el primer build de desarrollo en un Android físico, PowerSync nunca conectaba (`Sync stream connection timed out after 30000ms`), aunque los clientes de Node sincronizaban.

**Causa.** Con Expo, el SDK usa por defecto streaming HTTP sobre `expo/fetch`. En los builds de desarrollo de Android, el inspector de red de Expo lee el cuerpo de una respuesta antes de entregarla, salvo que venga en `chunked` o con ciertos tipos de contenido; espera hasta 1 MB o hasta el final. La instancia responde por HTTP/2, como `application/vnd.powersync.bson-stream`, sin `Content-Length` ni `Transfer-Encoding` (comprobado contra la instancia: menos de 1 KB en 5 s), así que las cabeceras no llegan nunca. Reportado en [expo/expo#55271](https://github.com/expo/expo/issues/55271), abierto a esta fecha.

**Decisión.** `connectionMethod: WEB_SOCKET` en todos los builds (`src/data/syncOptions.ts`). Es solo JavaScript y OkHttp no aplica interceptores de red a WebSocket.

**Descartado.** Desactivar el inspector (`EX_DEV_CLIENT_NETWORK_INSPECTOR=false`) exige rehacer el build y quita la inspección de red. Alterar la cabecera `Accept` para que el inspector la ignore depende de un detalle interno de Expo.

**Costo.** La documentación de PowerSync prefiere HTTP cuando el cliente puede leer streams. Los builds de producción no llevan el inspector, pero no se ha probado HTTP en uno; se prefiere un solo transporte probado en desarrollo y producción. Revisar cuando Expo publique la corrección.
