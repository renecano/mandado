# Roadmap

| Fase | Contenido                                                                                                                                                                                                                                                           | Estado                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1    | Fundaciones: repo, CI, auth, hogares, invitaciones, lista compartida con sync en tiempo real y offline                                                                                                                                                              | Hecha                                  |
| 2    | Tiendas por artículo con precio por tienda; vista "voy a [tienda]"; notificaciones push agrupadas; aviso "X va a Costco"                                                                                                                                            | Hecha                                  |
| 3    | Comentarios por artículo (hilos) e historial de actividad del hogar                                                                                                                                                                                                 | Hecha                                  |
| 4    | Escaneo de ticket (cámara + OCR): marca comprado y registra precio, tienda y fecha; historial de compras                                                                                                                                                            | Hecha                                  |
| 5    | Predicción de cuándo se acaba cada artículo, evaluada con backtest contra baselines (intervalo fijo, último intervalo); precios de referencia de Profeco "Quién es Quién en los Precios"                                                                            | Hecha (backtest corrido el 2026-12-23) |
| 6    | Cierre del proyecto (borrar cuenta, datos documentados, identidad visual, accesibilidad, E2E con Maestro, mediciones por WebSocket y README final). **Decisión del 2026-12-15: el servicio no se publica en tiendas ni en web**; se distribuye con APK a la familia | Hecha                                  |
| 7    | Demo web pública con dos teléfonos y el servidor dentro de la página ([ADR 0012](adr/0012-demo-web.md))                                                                                                                                                             | Hecha                                  |

## Decisiones diferidas

- **Universal Links / App Links:** descartados al decidir no publicar en web. Las invitaciones usan el esquema propio `mandado://invite/CODE` y el código de 6 caracteres. Lo que haría falta está en la sección «Qué faltaría para publicarla» del README.
- **Nombre:** "Mandado" es provisional. Los identificadores (`mx.mandado.app`) deberían revisarse si algún día se publica.

## Pendiente, solo para el uso de la familia

Nada de esto bloquea la demo. Son pasos que piden una cuenta, un teléfono o compras reales, y están en [PENDIENTES_RENE.md](PENDIENTES_RENE.md): desplegar las reglas en PowerSync Cloud, Firebase para los avisos push, evaluar el OCR con tickets reales y la prueba con dos celulares.
