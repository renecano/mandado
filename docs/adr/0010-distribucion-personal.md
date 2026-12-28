# ADR 0010: distribución personal por APK, sin publicar

- Estado: aceptada (2026-12-15). El [ADR 0012](0012-demo-web.md) agrega una demo web; el servicio sigue sin publicarse.

> **2026-12-27:** se usa como app web instalable, no con APK ([ADR 0013](0013-app-web-neon.md)). Lo demás sigue vigente.

## Contexto

Mandado es un proyecto de portafolio. Lo usan la familia de quien lo construye y esa misma persona, en teléfonos Android conocidos. Las Fases 1 a 5 se diseñaron con la idea de una publicación posterior en Google Play, y la Fase 6 incluía preparar esa publicación.

## Decisión

No se publica en tiendas ni en web. Se distribuye con un APK `preview` (independiente, sin Metro) instalado a mano. Por eso se retiraron del repo:

- el aviso de privacidad público, el correo de derechos ARCO y el borrador del formulario de datos de Google Play;
- los App Links (`intentFilters`, `+native-intent`, `assetlinks.json`) y la carpeta `web/`;
- el perfil `production` de EAS y el bloque `submit`.

Se conserva lo que es buena práctica aunque no haya publicación: **borrar la cuenta desde la app**, la documentación de qué datos se guardan, dónde y por cuánto tiempo ([docs/DATOS.md](../DATOS.md)), y las pruebas que los respaldan.

## Consecuencias

- Las invitaciones se comparten como `mandado://invite/CÓDIGO` más el código de 6 caracteres; el enlace solo abre la app si ya está instalada.
- Solo hay entorno de desarrollo (`mandado-dev`). El README lista en «Qué faltaría para publicarla» lo que habría que hacer para publicar.
- La pantalla de medición desde el celular solo existe en el perfil EAS `measure` (`EXPO_PUBLIC_MEASURE=1`), nunca en el APK normal; una prueba lo verifica.
- Los secretos de GitHub Actions (`MANDADO_*`) solo los usan workflows manuales (`workflow_dispatch`); la llave `service_role` solo crea y borra cuentas `@example.test` y nunca va a EAS.
