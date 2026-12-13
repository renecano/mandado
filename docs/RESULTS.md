# Resultados medidos (Fase 1)

Medido el 2026-12-13 contra un proyecto de Supabase (región `us-east-1`) y una instancia gratuita de PowerSync, desde una laptop (i5-10210U, 8 GB, Windows, Node 24). La salida completa de cada script está en [`docs/results/`](results/).

| Qué se midió                                 | Resultado                                                        |
| -------------------------------------------- | ---------------------------------------------------------------- |
| Latencia entre clientes, escrituras aisladas | p50 0.81–0.82 s, p95 0.93–0.98 s (4 filas de 100)                |
| Latencia, escrituras seguidas                | p50 0.98 s, p95 1.09 s (100)                                     |
| Prueba offline                               | 16/16 comprobaciones; 0 altas perdidas; 0 escrituras descartadas |
| Aislamiento entre hogares                    | 15/15 comprobaciones                                             |

> **Atención con las latencias:** se midieron con streaming HTTP, antes de que la app pasara a WebSocket. La prueba offline y la de aislamiento ya se repitieron por WebSocket. La repetición de la latencia quedó a medias porque la laptop se quedó sin memoria, y está pendiente.

## Cómo reproducir

```bash
cp .env.example .env     # llena las 4 variables (la service_role es solo local)
npm run bench:latency    # → docs/results/latency.json
npm run bench:offline    # → docs/results/offline.json
npm run check:isolation  # → docs/results/isolation.json
```

Cada script crea usuarios y un hogar efímeros (`@example.test`) y los borra al terminar. Si una ejecución se interrumpe, `npm run bench:cleanup` borra los restos (solo cuentas `mandado-bench-*@example.test`).

## Método

- **Clientes:** dos clientes headless con `@powersync/node` (SQLite real, mismo núcleo de sync que la app) en un mismo proceso y reloj. La app y los scripts toman las opciones de conexión de `src/data/syncOptions.ts`, para evitar sesgo por desfase de relojes.
- **Latencia:** se mide desde justo antes de escribir en el SQLite local de A hasta el primer evento de consulta reactiva en B que ya contiene el cambio. Ruta completa: SQLite A → cola → PostgREST → Postgres → WAL → PowerSync → SQLite B. 5 operaciones de calentamiento descartadas; 100 mediciones por fila; percentiles por rango más cercano.
- **Offline:** A se desconecta, hace operaciones (altas, palomeos, ediciones, borrados y casos de conflicto) mientras B escribe en línea; A reconecta. Se verifica que A, B y el servidor terminan con filas idénticas y que no se perdió ninguna alta.
- **Aislamiento:** una tercera persona ajena no recibe filas por sync ni puede leer o escribir por la API.

## Límites conocidos del método

- **No se midió el transporte de React Native.** Los clientes son de Node: comparten con la app el protocolo de sync, pero no la implementación de WebSocket, el adaptador de SQLite, el motor de JavaScript (V8 frente a Hermes) ni el hardware. Estas pruebas tampoco vieron que la app no conectaba en Android (ver [Incidencias](#incidencias)).
- Ambos clientes corren en la misma máquina y red: no representa la latencia de dos celulares con datos móviles.
- Cuenta de PowerSync gratuita y Supabase de desarrollo: otras regiones o planes darán otros números.
- B se entera por una consulta reactiva con la limitación por defecto del SDK (30 ms), así que cada muestra puede incluir hasta unos 30 ms de esa espera. La app usa el mismo valor por defecto.
- "Sin conexión" se simula desconectando el cliente de PowerSync, no cortando la red del sistema: no cubre redes intermitentes ni el cierre de la app a media subida.
- Una sola corrida por script, el mismo día: no hay datos de variación entre días ni con hogares grandes o muchos clientes a la vez.

## Cómo medir desde el celular (propuesta, sin implementar)

No se pueden restar marcas de tiempo de dos aparatos: sus relojes no coinciden. Conviene medir ida y vuelta con el reloj del celular.

1. Una pantalla solo de desarrollo escribe un artículo marcado y guarda `performance.now()`.
2. Un script en la laptop, miembro de un hogar de prueba, lo palomea en cuanto lo recibe y registra cuánto tardó en responder.
3. El celular anota cuándo su consulta reactiva lo ve palomeado. La muestra es esa diferencia, menos el tiempo de respuesta del script.
4. 100 muestras separadas 1.2 s, exportadas como JSON con `Share` de React Native (sin dependencias nativas), por separado en Wi-Fi y con datos móviles, e idealmente en un build de producción.

El resultado incluiría `op-sqlite`, Hermes, el WebSocket de React Native y la red real. Es una ida y vuelta: dividirla entre dos sería una estimación, no una medición.

## Latencia de sincronización

Con streaming HTTP (ver la nota del principio). Milisegundos, 100 muestras por fila, 0 escrituras descartadas.

| Operación         | Sentido | Situación | p50 | p95  | máx. |
| ----------------- | ------- | --------- | --- | ---- | ---- |
| Agregar artículo  | A → B   | aislada   | 821 | 979  | 1141 |
| Agregar artículo  | B → A   | aislada   | 812 | 985  | 1136 |
| Palomear artículo | A → B   | aislada   | 817 | 969  | 1025 |
| Editar cantidad   | A → B   | aislada   | 808 | 931  | 1037 |
| Agregar artículo  | A → B   | seguida   | 981 | 1087 | 1128 |

- **Aislada:** pasan 1.2 s entre escrituras. **Seguida:** la siguiente se hace 30 ms después de ver la anterior. El SDK sube la cola como máximo una vez por segundo (`crudUploadThrottleMs`, el valor por defecto que también usa la app), por eso las seguidas tardan más.
- Como referencia de la red, una ida y vuelta HTTP a Supabase desde la misma máquina tardó p50 98 ms y p95 198 ms (20 muestras). No se midió cuánto aporta cada tramo restante de la ruta.

## Prueba offline

A hizo **76 operaciones sin conexión** (40 altas, 10 palomeos, 10 ediciones, 5 borrados, 5 de conflicto y 6 sumas) mientras B hacía 21 en línea.

- Al reconectar, la cola de A quedó vacía en **7.3 s** y los tres estados (A, B y servidor) fueron idénticos en **7.8 s** (80 filas). Se midió un solo tamaño de cola.
- 0 altas perdidas (40 de A y 10 de B) y 0 escrituras descartadas por el servidor.

| Caso de conflicto                                | Resultado observado                                     |
| ------------------------------------------------ | ------------------------------------------------------- |
| Los dos palomean el mismo artículo               | Gana quien llegó primero al servidor                    |
| A edita lo que B borró                           | Queda borrado; la edición se conserva en la fila oculta |
| Los dos escriben una cantidad distinta           | Gana el último en llegar                                |
| A cambia la nota y B la cantidad                 | Se conservan las dos                                    |
| Sumas concurrentes (5 de +1 en A y 5 de +2 en B) | No se pierde ninguna: de 2 a 17                         |
| Sumas con decimales (+0.5 y +1)                  | De 2 a 3.5                                              |
| Deshacer un borrado ya sincronizado              | Vuelve a verse en B con la edición hecha mientras tanto |

También se comprobó que "limpiar comprados" (12 artículos) llega al otro cliente.

## Aislamiento entre hogares

Una tercera persona, de otro hogar, **no recibió** por sync artículos, listas, hogar, membresías ni perfiles ajenos, y el hogar original tampoco recibió nada del suyo. Por la API no pudo leer, editar, insertar, sumar cantidades ni restaurar artículos ajenos; sin sesión no se lee nada; y solo quien es owner ve quién entró con las invitaciones. Una escritura local indebida fue rechazada por el servidor sin bloquear la cola.

## Incidencias

**La app no conectaba en Android (2026-12-13).** En el primer build de desarrollo en un celular, el sync vencía a los 30 s. El inspector de red de Expo retenía el flujo HTTP; se cambió a WebSocket ([ADR 0002](adr/0002-offline-sync.md#transporte-del-sync-websocket-2026-12-13)) y se repitieron por WebSocket la prueba offline y la de aislamiento (la latencia está pendiente). Las pruebas en Node no podían detectarlo, porque no pasan por el HTTP de Android. La corrección está pendiente de confirmarse en el celular.

**Primera corrida.**

La instancia de PowerSync no aceptaba la audiencia `authenticated` de Supabase (`PSYNC_S2105`), así que ningún cliente sincronizaba. El script se quedaba esperando sin decir por qué y, al interrumpirlo, dejó datos de prueba en el proyecto. Se corrigió la configuración (ver [SETUP](SETUP.md)) y, en el repo, el script ahora falla a los 30 s con la causa, y existe `npm run bench:cleanup` ([#14](https://github.com/renecano/mandado/pull/14)).

La primera versión de la prueba de latencia encadenaba las escrituras cada 30 ms, así que solo habría medido el caso "seguida". Antes de publicar números se separaron las dos situaciones.
