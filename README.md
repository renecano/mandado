# Mandado

**Lista de compras familiar compartida para México.** Una lista por hogar que todos editan a la vez, funciona sin señal dentro del súper y avisa qué se les está acabando.

![Recorrido de la app en un emulador de Android: hogar, sugerencias, tienda y precio, comentarios y «Voy a una tienda»](docs/capturas/demo.gif)

_Recorrido real grabado por la prueba E2E (Maestro, emulador de Android 14), no una maqueta._

## En una pantalla

|                        |                                                                                                                                                                                                                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Problema**           | Una familia compra en varias tiendas por semana (Costco, Sam's, Bodega Aurrerá, Garis, mercado). Lo resuelve con notas y WhatsApp: se duplican artículos, nadie sabe qué ya se compró y dentro de la tienda a veces no hay señal.                                                                                            |
| **Qué hace**           | Lista única por hogar, en tiempo real y sin conexión · tiendas y precio por tienda con «Voy a [tienda]» y total estimado · comentarios por artículo e historial del hogar · avisos agrupados · escaneo de tickets con OCR en el teléfono · sugerencias de «se te está acabando» · borrar la cuenta y sus datos desde la app. |
| **Cómo está hecha**    | Expo (React Native, TypeScript estricto) → SQLite local con **PowerSync** → **Supabase** (Postgres con RLS, Auth, Edge Functions). Escribe siempre en el teléfono y sincroniza después; las reglas de acceso viven en la base de datos, no en la app. Decisiones en [11 ADRs](docs/adr/).                                    |
| **Lo medido**          | Latencia entre dos clientes p50 0.8 s y p95 ≈ 1 s · 76 operaciones sin conexión convergen en 5.6 s tras reconectar, sin perder ninguna · aislamiento entre hogares 15/15 · más de 500 pruebas unitarias, 16 archivos pgTAP y 3 recorridos E2E contra un backend levantado desde cero. Detalle y límites abajo.               |
| **Qué no está medido** | Precisión del OCR de tickets y de las predicciones: el método y las herramientas están listos, faltan las fotos reales y los datos. **No se afirma ninguna cifra** hasta tenerlas.                                                                                                                                           |
| **Estado**             | Funcional y probado; **no se publica** (proyecto de portafolio, se instala por APK en los celulares de la familia). Qué faltaría para publicarla: [más abajo](#qué-faltaría-para-publicarla).                                                                                                                                |

## Capturas

<table>
  <tr>
    <td><img src="docs/capturas/lista.png" width="200" alt="Lista del hogar con artículos agrupados por categoría"></td>
    <td><img src="docs/capturas/sugerencias.png" width="200" alt="Sugerencias «Se te está acabando» con la última tienda y precio"></td>
    <td><img src="docs/capturas/tiendas-y-precios.png" width="200" alt="Tiendas y precio por tienda de un artículo"></td>
    <td><img src="docs/capturas/voy-a-costco.png" width="200" alt="Vista «Voy a Costco» con el total estimado"></td>
  </tr>
  <tr>
    <td align="center">Lista compartida</td>
    <td align="center">Se te está acabando</td>
    <td align="center">Tiendas y precios</td>
    <td align="center">Voy a una tienda</td>
  </tr>
  <tr>
    <td><img src="docs/capturas/comentarios.png" width="200" alt="Comentarios de un artículo"></td>
    <td><img src="docs/capturas/historial.png" width="200" alt="Historial del hogar"></td>
    <td><img src="docs/capturas/lista-oscuro.png" width="200" alt="Lista en modo oscuro"></td>
    <td><img src="docs/capturas/inicio-oscuro.png" width="200" alt="Inicio en modo oscuro"></td>
  </tr>
  <tr>
    <td align="center">Comentarios</td>
    <td align="center">Historial</td>
    <td align="center">Modo oscuro</td>
    <td align="center">Modo oscuro</td>
  </tr>
</table>

Las capturas las genera la prueba E2E ([cómo](docs/TESTING.md)); el guion para grabar un video con dos celulares está en [docs/GUION_VIDEO.md](docs/GUION_VIDEO.md).

## Resultados medidos

Medido contra servicios reales (el 2026-12-15 desde un runner de GitHub Actions, por WebSocket, y el 2026-12-13 desde una laptop). Método, tablas y límites en [docs/RESULTS.md](docs/RESULTS.md); los JSON originales en [docs/results/](docs/results/).

- **Latencia entre dos clientes (Actions, WebSocket):** p50 0.79–0.82 s y p95 0.94–0.97 s con escrituras aisladas; p50 0.97 s y p95 1.07 s con escrituras seguidas (100 muestras por fila, 0 escrituras descartadas). En la laptop con HTTP salió casi igual (p50 0.81–0.82 s, p95 0.93–0.98 s). Falta medirla en un celular real ([guía](docs/MEDICION_CELULAR.md)).
- **Sin conexión:** 76 operaciones offline más 21 en línea convergen a filas idénticas en 5.6 s tras reconectar (7.8 s en la laptop), con 0 altas perdidas y sin perder sumas concurrentes (16/16 comprobaciones en las dos corridas).
- **Aislamiento entre hogares:** 15/15 comprobaciones en las dos corridas.
- **Seguridad de la base:** RLS en las 22 tablas y permisos de funciones cerrados por defecto; auditoría y hallazgos corregidos en [docs/AUDITORIA_SEGURIDAD.md](docs/AUDITORIA_SEGURIDAD.md).
- **Accesibilidad:** contraste AA del texto y 3:1 en contornos, roles y etiquetas verificados por pruebas; lo que requiere TalkBack queda como lista manual ([docs/ACCESIBILIDAD.md](docs/ACCESIBILIDAD.md)).

**Todavía sin cifras:** la evaluación del OCR de tickets ([método](docs/EVALUACION_TICKETS.md)) y el backtest de las predicciones contra líneas base ([método](docs/EVALUACION_PREDICCIONES.md)). Tampoco hay comparación medida contra alternativas como un grupo de mensajes.

## Cómo se prueba

| Capa                  | Qué hay                                                                                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unitarias y pantallas | Jest + Testing Library; cobertura medida y huecos conocidos en [docs/TESTING.md](docs/TESTING.md)                                                                                  |
| Datos                 | Pruebas con SQLite real (conflictos, subida, repositorios) y **pgTAP** contra Postgres (RLS, funciones, triggers) en cada PR                                                       |
| E2E                   | Maestro en un emulador, en GitHub Actions, contra **Supabase local y PowerSync autoalojado levantados en el mismo job**, sin secretos ([ADR 0011](docs/adr/0011-e2e-hermetico.md)) |
| Mediciones            | Latencia, sin conexión y aislamiento contra los servicios reales, en un workflow manual                                                                                            |

El E2E encontró fallos reales que las pruebas unitarias no veían (el teclado tapaba el cuadro de comentarios en Android; un precio escrito se perdía al salir de la pantalla; el rango de las sugerencias podía salir negativo): quedaron corregidos, con su prueba.

## Cómo probarlo

**En vivo:** no hay despliegue público; se instala un APK a mano.

**Local:**

1. Requisitos: Node 24, una cuenta de Supabase y una de PowerSync (planes gratuitos) y una de Expo (EAS).
2. `npm install`
3. Copia `.env.example` a `.env` y llena las tres variables.
4. Aplica las migraciones (`npx supabase link` y `npx supabase db push --remote`) y despliega `powersync/sync-streams.yaml` en tu instancia de PowerSync.
5. Genera el build en la nube: `npx eas-cli@latest build --profile development --platform android` e instálalo en el celular (el perfil `preview` genera un APK independiente).
6. `npm start` y abre el build.

Pasos detallados de cuentas y servicios: [docs/SETUP.md](docs/SETUP.md). Prueba con dos celulares: [docs/TWO_PHONES.md](docs/TWO_PHONES.md).

## Mapa del repo

| Ruta            | Contenido                                                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`      | Rutas (Expo Router)                                                                                                                                               |
| `src/features/` | Lógica y pantallas por dominio (hogares, artículos, tiendas, comentarios, tickets, predicciones)                                                                  |
| `src/data/`     | Escrituras a SQLite local y subida a Supabase                                                                                                                     |
| `src/lib/`      | Supabase, PowerSync, i18n, tema                                                                                                                                   |
| `supabase/`     | Migraciones, pruebas pgTAP y Edge Functions                                                                                                                       |
| `powersync/`    | Sync Streams y la configuración del PowerSync autoalojado de las pruebas                                                                                          |
| `.maestro/`     | Recorridos E2E                                                                                                                                                    |
| `docs/`         | [Arquitectura](docs/ARCHITECTURE.md), [modelo de datos](docs/DATA_MODEL.md), [datos que se guardan](docs/DATOS.md), [roadmap](docs/ROADMAP.md), [ADRs](docs/adr/) |
| `scripts/`      | Mediciones y evaluaciones reproducibles, generador de íconos                                                                                                      |

## Datos con fuente

- **Catálogo semilla de productos (~200):** curado a mano por el proyecto; sin fuente oficial. Ver [DATA_MODEL.md](docs/DATA_MODEL.md#catálogo-semilla-no-es-tabla).
- **dunnhumby «The Complete Journey» (backtest de predicciones):** datos de EE. UU., uso no comercial; solo se publican agregados. Ver [DATOS_EXTERNOS.md](docs/DATOS_EXTERNOS.md). Pendiente de descargar.
- **Profeco «Quién es Quién en los Precios» (precios de referencia):** pendiente de descargar y de confirmar su licencia y su cobertura de Toluca y Metepec; si no la hay se dirá y no se simulará.
- **Valores por categoría de las predicciones:** puestos a mano como punto de partida (supuestos, no mediciones); la app los mezcla con lo aprendido del historial de cada hogar.

## IA responsable

El OCR de tickets corre en el teléfono, no guarda las fotos y siempre pide confirmación; las sugerencias se calculan en el teléfono con las compras del propio hogar y se pueden descartar. Qué toca cada parte y sus límites: [docs/RESPONSIBLE_AI.md](docs/RESPONSIBLE_AI.md). Hasta tener la evaluación con tickets reales no se afirma ninguna precisión.

## Límites

- Una invitación vale para varias personas hasta que expire (7 días) o se revoque. Quien es owner ve quién entró con cada una, pero no puede limitar cuántas personas la usan.
- Los enlaces `mandado://invite/CODE` solo abren la app si ya está instalada; no hay enlaces web.
- Resolución de conflictos: ver [ADR 0003](docs/adr/0003-conflictos.md) (por ejemplo, el borrado gana a la edición, y dos ediciones simultáneas de cantidad se resuelven por el último en llegar al servidor).
- Si la sesión se revoca, los datos ya descargados siguen visibles en ese teléfono. Cerrar sesión en el teléfono sí los borra.
- Deshacer un borrado solo está disponible unos segundos; no hay papelera.
- El plan gratuito de PowerSync permite 50 conexiones simultáneas y desaprovisiona la instancia tras 7 días sin actividad.
- Las mediciones de latencia son de clientes de Node (WebSocket) en un runner o una laptop: no usan el transporte de React Native ni representan dos celulares con datos móviles.
- El E2E usa PowerSync autoalojado, no la nube: demuestra que las reglas del repositorio y la app funcionan juntas, no que tu instancia de la nube esté configurada igual ([ADR 0011](docs/adr/0011-e2e-hermetico.md)).
- Los avisos push están implementados y probados con pruebas automáticas, pero requieren Firebase y todavía no se han probado en un teléfono real.
- El ícono es provisional (variante C2, [docs/identidad](docs/identidad/README.md)).
- La prueba manual con dos celulares ([docs/TWO_PHONES.md](docs/TWO_PHONES.md)) todavía no está registrada.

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
