# Resultados medidos

Dos corridas contra los servicios reales (Supabase `us-east-1` y una instancia gratuita de PowerSync). La salida completa de cada script está en [`docs/results/`](results/) (laptop) y [`docs/results/actions/`](results/actions/) (GitHub Actions).

- **GitHub Actions, WebSocket, 2026-12-15** (la corrida vigente): runner `ubuntu-latest` (AMD EPYC 9V45, 4 hilos, 16 GB, Node 24), workflow manual `Mediciones (WebSocket)`.
- **Laptop, 2026-12-13** (i5-10210U, 8 GB, Windows, Node 24): la latencia se midió con streaming HTTP, antes de que la app pasara a WebSocket; offline y aislamiento ya por WebSocket.

| Qué se midió                                 | GitHub Actions (WebSocket)                                                                | Laptop (2026-12-13)                         |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------- |
| Latencia entre clientes, escrituras aisladas | p50 0.79–0.82 s, p95 0.94–0.97 s (4 filas de 100)                                         | p50 0.81–0.82 s, p95 0.93–0.98 s (HTTP)     |
| Latencia, escrituras seguidas                | p50 0.97 s, p95 1.07 s (100)                                                              | p50 0.98 s, p95 1.09 s (HTTP)               |
| Prueba offline                               | 16/16 comprobaciones; 0 altas perdidas; 0 descartadas; idénticos en 5.6 s tras reconectar | 16/16; 0 altas perdidas; idénticos en 7.8 s |
| Aislamiento entre hogares                    | 15/15 comprobaciones                                                                      | 15/15 comprobaciones                        |

Las dos corridas coinciden: la mediana de punta a punta queda cerca de 0.8 s y el p95 por debajo de 1.1 s. Gran parte de ese tiempo es la espera por diseño del SDK (la cola de subida se vacía como máximo una vez por segundo, ver Método), no la red: una ida y vuelta HTTP a Supabase desde el runner tardó p50 60 ms y p95 80 ms (20 muestras).

> Estas medidas no incluyen el transporte de React Native ni un celular real; eso lo cubre la medición desde el celular (abajo), todavía sin resultados.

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
- Una corrida por script y por entorno (laptop el 2026-12-13, Actions el 2026-12-15): no hay datos de variación entre días ni con hogares grandes o muchos clientes a la vez.

## Cómo medir desde el celular

Implementado: pantalla de medición (solo en el build `measure`) y script de la laptop. Pasos, método y límites en [MEDICION_CELULAR.md](MEDICION_CELULAR.md). **Todavía no hay resultados**: faltan las corridas con el celular real (Wi-Fi y datos móviles).

## Mediciones desde GitHub Actions

El workflow manual `Mediciones (WebSocket)` (`.github/workflows/bench.yml`) repite latencia, offline y aislamiento por WebSocket desde un runner de GitHub (otra red y otro CPU que la laptop) y sube los JSON como artefacto. Necesita los secretos del repositorio descritos en [TESTING.md](TESTING.md). **Corrido el 2026-12-15** (resultados en la tabla del principio y en [`results/actions/`](results/actions/)).

## Latencia de sincronización

Milisegundos, 100 muestras por fila, 0 escrituras descartadas. Primero GitHub Actions por WebSocket (2026-12-15) y debajo la laptop por streaming HTTP (2026-12-13).

**GitHub Actions, WebSocket**

| Operación         | Sentido | Situación | mín. | p50 | p95  | máx. |
| ----------------- | ------- | --------- | ---- | --- | ---- | ---- |
| Agregar artículo  | A → B   | aislada   | 389  | 801 | 970  | 1167 |
| Agregar artículo  | B → A   | aislada   | 625  | 790 | 956  | 1009 |
| Palomear artículo | A → B   | aislada   | 529  | 817 | 942  | 1045 |
| Editar cantidad   | A → B   | aislada   | 603  | 800 | 940  | 1011 |
| Agregar artículo  | A → B   | seguida   | 775  | 973 | 1072 | 1186 |

**Laptop, streaming HTTP**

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

- Al reconectar, la cola de A quedó vacía en **5.2 s** y los tres estados (A, B y servidor) fueron idénticos en **5.6 s** (80 filas) en GitHub Actions; en la laptop fueron 7.3 s y 7.8 s. Se midió un solo tamaño de cola (76 operaciones).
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
