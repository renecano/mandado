# Roadmap

| Fase | Contenido                                                                                                                                                                                | Estado                                              |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 1    | Fundaciones: repo, CI, auth, hogares, invitaciones, lista compartida con sync en tiempo real y offline                                                                                   | Hecha                                               |
| 2    | Tiendas por artículo con precio por tienda; vista "voy a [tienda]"; notificaciones push agrupadas; aviso "X va a Costco"                                                                 | Hecha                                               |
| 3    | Comentarios por artículo (hilos) e historial de actividad del hogar                                                                                                                      | Hecha                                               |
| 4    | Escaneo de ticket (cámara + OCR): marca comprado y registra precio, tienda y fecha; historial de compras                                                                                 | Hecha                                               |
| 5    | Predicción de cuándo se acaba cada artículo, evaluada con backtest contra baselines (intervalo fijo, último intervalo); precios de referencia de Profeco "Quién es Quién en los Precios" | Hecha (resultados del backtest pendientes de datos) |
| 6    | Preparación para tiendas (borrar cuenta, privacidad, identidad visual, App Links, accesibilidad). Al final del proyecto: E2E con Maestro, mediciones por WebSocket y README final        | En curso                                            |

## Decisiones diferidas

- **Universal Links / App Links:** necesitan un dominio con `apple-app-site-association` y `assetlinks.json`. En la Fase 1 las invitaciones usan el esquema propio `mandado://invite/CODE` y el código de 6 caracteres; se resuelve en la Fase 6, con `renecano.com`.
- **Nombre:** "Mandado" es provisional. Los identificadores (`mx.mandado.app`) deben revisarse antes de publicar.
