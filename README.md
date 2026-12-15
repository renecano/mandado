# Mandado

Lista de compras familiar compartida para México (nombre provisional). Funciona sin conexión, se sincroniza entre los celulares de la familia y está pensada para usarse con una mano dentro del súper.

> Estado: **Fase 1 de 6** (fundaciones). Las secciones marcadas "pendiente" se llenan en fases posteriores; no hay resultados inventados.

## Problema y fuentes

Una familia mexicana compra en varias tiendas por semana (Costco, Sam's, Bodega Aurrerá, Garis, mercado), con precios en pesos y unidades como kilo y pieza. Hoy lo resuelve con notas sueltas y mensajes de WhatsApp: se duplican artículos, nadie sabe qué ya se compró y dentro de la tienda a veces no hay señal.

Mandado propone una lista única por hogar que todos editan en tiempo real, también sin conexión. Las fuentes de datos del proyecto se documentan en [Datos con fuente](#datos-con-fuente).

## Cómo probarlo

**En vivo:** pendiente — requiere un build de desarrollo instalado en tu celular (ver abajo). No hay despliegue público en la Fase 1.

**Local:**

1. Requisitos: Node 24, una cuenta de Supabase y una de PowerSync (planes gratuitos), y una cuenta de Expo (EAS).
2. `npm install`
3. Copia `.env.example` a `.env` y llena las tres variables.
4. Aplica las migraciones a tu proyecto de Supabase (`npx supabase link` y `npx supabase db push --remote`) y despliega `powersync/sync-streams.yaml` en tu instancia de PowerSync.
5. Genera el build de desarrollo en la nube: `npx eas-cli@latest build --profile development --platform android` (o `ios`) e instálalo en el celular.
6. `npm start` y abre el build.

Pasos detallados de cuentas y servicios: [docs/SETUP.md](docs/SETUP.md). Prueba con dos celulares: [docs/TWO_PHONES.md](docs/TWO_PHONES.md).

## Resultados medidos contra alternativas simples

Medido contra servicios reales (el 2026-12-15 desde un runner de GitHub Actions, por WebSocket, y el 2026-12-13 desde una laptop). Método, tablas y límites en [docs/RESULTS.md](docs/RESULTS.md); los JSON originales en [docs/results/](docs/results/).

- **Latencia entre dos clientes (Actions, WebSocket):** p50 0.79–0.82 s y p95 0.94–0.97 s con escrituras aisladas; p50 0.97 s y p95 1.07 s con escrituras seguidas (100 muestras por fila, 0 escrituras descartadas). En la laptop con HTTP salió casi igual (p50 0.81–0.82 s, p95 0.93–0.98 s). Falta medirla en un celular real ([guía](docs/MEDICION_CELULAR.md)).
- **Sin conexión:** 76 operaciones offline más 21 en línea convergen a filas idénticas en 5.6 s tras reconectar (7.8 s en la laptop), con 0 altas perdidas y sin perder sumas concurrentes (16/16 comprobaciones en las dos corridas).
- **Aislamiento entre hogares:** 15/15 comprobaciones en las dos corridas.

Todavía no hay comparación medida contra alternativas (por ejemplo, un grupo de mensajes). La evaluación del OCR de tickets y de las predicciones de recompra está definida pero sin resultados: falta material real ([tickets](docs/EVALUACION_TICKETS.md), [predicciones](docs/EVALUACION_PREDICCIONES.md)).

## Mapa del repo

| Ruta            | Contenido                                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`      | Rutas (Expo Router)                                                                                                        |
| `src/features/` | Lógica y pantallas por dominio                                                                                             |
| `src/lib/`      | Supabase, PowerSync, i18n, utilidades                                                                                      |
| `supabase/`     | Migraciones y pruebas pgTAP                                                                                                |
| `powersync/`    | Sync Streams                                                                                                               |
| `docs/`         | [Arquitectura](docs/ARCHITECTURE.md), [modelo de datos](docs/DATA_MODEL.md), [roadmap](docs/ROADMAP.md), [ADRs](docs/adr/) |
| `scripts/`      | Mediciones reproducibles                                                                                                   |

## Datos con fuente

- **Catálogo semilla de productos (~200):** curado a mano por el proyecto; sin fuente oficial. Ver [DATA_MODEL.md](docs/DATA_MODEL.md#catálogo-semilla-no-es-tabla).
- **Precios de referencia de Profeco ("Quién es Quién en los Precios"):** pendiente — Fase 5.

## Licencia de los datos y lo que no cubren

El código es MIT. El catálogo semilla no es un padrón de precios ni de marcas, no contiene precios y no cubre presentaciones, regiones ni productos de temporada. Los datos de Profeco (Fase 5) tendrán su licencia y fecha de corte documentadas al integrarse.

## IA responsable

El OCR de tickets (Fase 4) corre en el teléfono, no guarda las fotos y siempre pide confirmación; la predicción (Fase 5) está pendiente. Qué datos toca cada parte, qué se guarda y sus límites: [docs/RESPONSIBLE_AI.md](docs/RESPONSIBLE_AI.md). Los resultados medidos del OCR se publicarán en [docs/EVALUACION_TICKETS.md](docs/EVALUACION_TICKETS.md); hasta entonces no se afirma ninguna precisión.

## Límites

- Una invitación vale para varias personas hasta que expire (7 días) o se revoque. Quien es owner ve quién entró con cada una, pero no puede limitar cuántas personas la usan.
- Los enlaces `mandado://invite/CODE` solo abren la app si ya está instalada; no hay enlaces web (la app no se publica, ver «Qué faltaría para publicarla»).
- Resolución de conflictos: ver [ADR 0003](docs/adr/0003-conflictos.md) (por ejemplo, el borrado gana a la edición, y dos ediciones simultáneas de cantidad se resuelven por el último en llegar al servidor).
- Si la sesión se revoca, los datos ya descargados siguen visibles en ese teléfono (la cuenta no puede sincronizar hasta volver a entrar). Cerrar sesión en el teléfono sí los borra.
- Deshacer un borrado solo está disponible unos segundos; no hay papelera.
- El plan gratuito de PowerSync permite 50 conexiones simultáneas y desaprovisiona la instancia tras 7 días sin actividad.
- Las mediciones son de clientes de Node en una sola máquina: no usan el transporte de React Native ni representan dos celulares con datos móviles.
- Desarrollado sin emulador: los tests de base de datos corren en CI. La prueba manual con dos celulares ([docs/TWO_PHONES.md](docs/TWO_PHONES.md)) todavía no está registrada.

## Siguiente paso

Fase 2: tiendas por artículo con precio por tienda, vista "voy a [tienda]" y notificaciones agrupadas. Ver [ROADMAP](docs/ROADMAP.md).

## Qué faltaría para publicarla

Mandado **no se publica**: es un proyecto de portafolio que usamos mi familia y yo con APKs instalados a mano ([ADR 0010](docs/adr/0010-distribucion-personal.md)). Es una decisión, no un olvido. Si algún día se publicara, faltaría:

- **Aviso de privacidad público** y un correo para derechos ARCO (LFPDPPP). El inventario técnico que lo respaldaría ya existe en [docs/DATOS.md](docs/DATOS.md).
- **Formulario de seguridad de datos de Google Play** (qué se recolecta y para qué), a partir de ese mismo inventario.
- **App Links** (`assetlinks.json` con la huella de firma en un dominio) para que las invitaciones abran la app desde un enlace https; hoy se usa `mandado://invite/CÓDIGO` y el código de 6 caracteres.
- **Entorno de producción**: proyecto Supabase e instancia PowerSync separados de `mandado-dev`, perfil `production` en EAS con sus variables y pipeline de migraciones hacia ese entorno.
- **Cuentas de tienda** (Google Play Console; pago único) y revisión de la política de permisos de cámara y notificaciones.
- Revisar el nombre «Mandado» y el identificador `mx.mandado.app`.

## Licencia y atribución

[MIT](LICENSE) © 2026 renecano. Construido con Expo, Supabase y PowerSync.
