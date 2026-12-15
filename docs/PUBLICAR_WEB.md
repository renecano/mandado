# Qué subir a renecano.com

Todo lo que va a la web está en [`web/`](../web). **No toca ningún otro repositorio.** Se sube tal cual a la raíz del sitio.

| Archivo en el repo                  | Debe quedar en                                     | Para qué                                                   |
| ----------------------------------- | -------------------------------------------------- | ---------------------------------------------------------- |
| `web/mandado/privacidad/index.html` | `https://renecano.com/mandado/privacidad/`         | Aviso de privacidad (Play lo pide)                         |
| `web/mandado/invitar/index.html`    | `https://renecano.com/mandado/invitar/<CÓDIGO>`    | Página a la que llega quien no tiene la app, con el código |
| `web/.well-known/assetlinks.json`   | `https://renecano.com/.well-known/assetlinks.json` | Android verifica que la app puede abrir esos enlaces       |
| `web/_redirects`                    | raíz del sitio (solo Cloudflare Pages/Netlify)     | Que cualquier código use la misma página                   |

## Antes de subir

1. **Completar el aviso** (`[POR COMPLETAR]` en `privacidad/index.html`): nombre de la persona responsable, correo de contacto y regiones.
2. **La huella de la firma** en `assetlinks.json`. Hoy dice `REEMPLAZAR:CON:LA:HUELLA…` a propósito: con eso los enlaces no se verifican y se abre el navegador (no se rompe nada). Para obtenerla:
   - Con el build de EAS: `eas credentials` → Android → _Keystore_ → muestra **SHA256 Fingerprint**.
   - Si publicas por Google Play con _Play App Signing_ (lo normal): en Play Console → _Integridad de la app_ → _Firma de apps_ → "Huella digital del certificado SHA-256" de la **clave de firma de la app**. Esa es la que cuenta en producción; puedes poner las dos separadas por coma.
   - Formato: `AA:BB:CC:…` (32 pares).
3. Si `https://renecano.com/.well-known/assetlinks.json` **ya existe** (otra app), no lo sobrescribas: agrega este objeto al arreglo.
4. Si el sitio no es Cloudflare Pages/Netlify, necesitas la regla equivalente: `/mandado/invitar/*` → `/mandado/invitar/index.html` sin cambiar la URL. Sin regla, el enlace da 404 al que no tiene la app (el App Link sigue funcionando para quien sí la tiene).

## Después de subir

1. Comprobar en el navegador: la política, `…/mandado/invitar/ABC234` (debe mostrar el código) y que `assetlinks.json` responde `200` con `Content-Type: application/json`.
2. Activar en la app los enlaces: poner en `.env` / EAS `EXPO_PUBLIC_INVITE_WEB_BASE=https://renecano.com` y `EXPO_PUBLIC_PRIVACY_URL=https://renecano.com/mandado/privacidad/`. Sin esas variables, la app sigue compartiendo `mandado://invite/CODE` y no muestra el botón de privacidad.
3. Verificación de Android: `adb shell pm get-app-links mx.mandado.app` debe decir `verified` (o revisar en Play Console).

## iOS

Universal Links necesitan `apple-app-site-association`, un Team ID de Apple y una cuenta de desarrollador de pago. No se prepara: la app es Android-only hoy (decisión del dueño del proyecto).
