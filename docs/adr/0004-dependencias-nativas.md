# ADR 0004 — Dependencias nativas de las Fases 2 a 6

- Estado: aceptada
- Fecha: 2026-12-15

## Contexto

Cada dependencia con código nativo obliga a rehacer el development build (EAS, ~15–20 min y una cuota mensual). Para que el usuario instale **un solo build** al final, se hizo un inventario de todo lo que las Fases 2–6 necesitan y se agrega junto, antes de escribir esas fases. Después de esto, una dependencia nativa nueva es una excepción que se avisa.

Regla que ordenó el inventario: solo entra lo que el código va a llamar en tiempo de ejecución. Los _config plugins_ sin código nativo propio (iconos, splash, `expo-build-properties`, intent filters de App Links) se pueden agregar después, porque solo cambian el build final, no la compatibilidad del build de desarrollo.

## Se agregan

| Paquete                        | Fase | Para qué                                                                                                                                                      |
| ------------------------------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `expo-notifications`           | 2, 3 | Push: registrar el token de Expo, canal de Android y mostrar/abrir avisos. Android exige FCM (ver SETUP).                                                     |
| `expo-image-picker`            | 4    | Fotos de la galería y cámara de respaldo si el escáner de Google no está disponible (sin Google Play services). Permisos con texto en español; sin micrófono. |
| `expo-file-system`             | 4    | Borrar las imágenes del ticket en cuanto se procesan (promesa de privacidad de la sección de IA responsable).                                                 |
| `expo-haptics`                 | 6    | Respuesta táctil al palomear: es de lo que más se nota en el súper, con una mano.                                                                             |
| `expo-font`                    | 6    | Tipografía propia (identidad visual) cargada en ejecución. Se instala ahora porque `useFonts` necesita el módulo nativo.                                      |
| `expo-splash-screen`           | 6    | Splash con tema claro y oscuro, y `preventAutoHideAsync` mientras cargan fuentes y sesión.                                                                    |
| `react-native-svg`             | 5, 6 | Logotipo, iconos propios y gráficas pequeñas (historial de precios, incertidumbre de la predicción) sin depender de imágenes rasterizadas.                    |
| `modules/ticket-scan` (propio) | 4    | Módulo local de Expo para Android con dos funciones: OCR con ML Kit y escáner de documentos de Google. Ver abajo.                                             |

También se aplican los parches que pedía `expo-doctor` (`expo` 58.1.3, `expo-dev-client` 58.0.23, `expo-router` 58.1.0). Con ellos `expo-doctor` pasa 20 de 20.

### Módulo propio `ticket-scan` (Android)

**OCR.** `com.google.mlkit:text-recognition:16.0.1`: el modelo latino (incluye español) va **dentro de la app**, así que reconoce sin red ni descargas, y ninguna foto sale del teléfono. Devuelve bloques, líneas y elementos con su caja y confianza. Las cajas son indispensables: en un ticket el nombre queda a la izquierda y el precio alineado a la derecha, y solo con las coordenadas se pueden volver a unir en renglones.

**Escáner.** `play-services-mlkit-document-scanner:16.0.0` (API de Google): detecta el borde del ticket, corrige la perspectiva y permite varias páginas, que es lo que necesita un ticket largo. Corre en Google Play services; la primera vez puede necesitar descargar su módulo.

**Por qué propio y no una librería.** Se revisó el código publicado en npm de cada candidata:

| Candidata                                                | Qué falla                                                                                                                                                                                            |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `expo-text-extractor` 2.0.0                              | Devuelve solo `string[]`, sin cajas: no se pueden reconstruir los renglones.                                                                                                                         |
| `@infinitered/react-native-mlkit-text-recognition` 5.0.1 | Compatible oficialmente con Expo SDK 54 (la línea 6.x, con SDK 56, no está publicada en npm); depende de un paquete `core` adicional. Sí devuelve cajas.                                             |
| `@react-native-ml-kit/text-recognition` 2.0.0            | Módulo del puente antiguo en Java (`compileSdk` 28 por defecto, `com.facebook.react:react-native:+`) que además incluye los modelos de chino, japonés, coreano y devanagari (~decenas de MB de más). |
| `react-native-document-scanner-plugin` 2.0.4             | Tiene abiertos reportes de fallo de build con Expo SDK 55 y de caída en Android (#175, #186).                                                                                                        |

El módulo propio son ~130 líneas de Kotlin y 30 de TypeScript, y usa solo API de `expo-modules-core` 58 que ya usan otros módulos de Expo (`AsyncFunction` con `Promise`, `OnActivityResult`). Se comprobaron los nombres y firmas contra los artefactos publicados de Google (`javap` sobre los `.aar`), incluido `Text.Line.getConfidence()`. La licencia de ML Kit permite incluirlo.

**Riesgo asumido.** El Kotlin solo se compila en EAS (la laptop no tiene toolchain de Android): se valida con un build de desarrollo desde este mismo PR, y el comportamiento del escáner en un teléfono real no se puede probar hasta que se instale. Si el escáner no está disponible, la app usa `expo-image-picker`.

**iOS.** El módulo solo existe en Android; en iOS `isTicketScanAvailable()` devuelve `false` y la lectura de tickets queda desactivada. Se puede agregar con Apple Vision cuando haya una cuenta de Apple Developer. Es un límite documentado, no una omisión.

## Se evaluaron y no se agregan

| Paquete                                                   | Motivo                                                                                                                |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `expo-camera`                                             | El escáner de Google trae su propia cámara con detección de bordes; `expo-image-picker` cubre la cámara de respaldo.  |
| `expo-image-manipulator`                                  | ML Kit corrige la orientación EXIF y el escáner ya entrega la imagen recortada.                                       |
| `expo-device`                                             | El token de push se obtiene sin él; no se necesita el nombre del dispositivo.                                         |
| `expo-clipboard`, `expo-sharing`                          | Compartir el código de invitación y exportar mediciones se resuelven con `Share` de React Native.                     |
| `expo-linear-gradient`, `expo-blur`                       | Adornos sin función.                                                                                                  |
| `react-native-reanimated`, `react-native-gesture-handler` | Ya vienen instalados como dependencias de Expo Router; las animaciones previstas caben en `Animated` de React Native. |

## Android: lo que cambia en el manifiesto

`POST_NOTIFICATIONS` y `RECEIVE_BOOT_COMPLETED` (notificaciones), `CAMERA` (cámara de respaldo) y los permisos de lectura de fotos en Android ≤ 12. `RECORD_AUDIO` se **elimina** explícitamente del manifiesto. Se comprobó con `expo prebuild`.

## Consecuencias

- Un solo build de desarrollo contiene todo lo nativo de las Fases 2–6. Lo que se agregue después (iconos, splash, App Links, fuentes embebidas) solo exige un build final.
- `google-services.json` (identificadores públicos de Firebase; el propio Expo dice que puede ir en el repo) se agrega cuando el usuario cree el proyecto de Firebase. Hasta entonces los builds no registran push.
- Se sube el peso de la app por ML Kit; se mide al final del proyecto.
