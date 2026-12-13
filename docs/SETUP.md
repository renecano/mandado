# Configuración de servicios (una sola vez)

Estos pasos requieren tus cuentas. Ninguna llave se sube al repo: van en `.env` (ignorado por git) y en las variables de entorno de EAS.

## 1. Supabase (proyecto de desarrollo)

1. En <https://supabase.com/dashboard> crea un proyecto (región cercana). Guarda la contraseña de la base de datos.
2. En _Project Settings → API_ copia **Project URL** y la llave **anon / publishable**. Ponlas en `.env` (copiado de `.env.example`) como `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY`. **Nunca** uses la llave `service_role` en la app.
3. Enlaza y aplica migraciones y configuración de auth (plantillas de correo con código):

   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-del-proyecto>
   npx supabase db push --remote
   npx supabase config push
   ```

4. Verifica en _Authentication → Email Templates_ que "Magic Link" y "Confirm signup" muestren `{{ .Token }}` (el código de 6 dígitos). Si `config push` no los aplicó, pega `supabase/templates/otp.html`.
5. El SMTP integrado de Supabase tiene un límite bajo de correos por hora: alcanza para probar con dos celulares. Para uso real configura SMTP propio (_Authentication → SMTP Settings_).

## 2. PowerSync (plan gratuito)

1. Crea cuenta en <https://dashboard.powersync.com>, un proyecto y una instancia (Cloud).
2. **Usuario de replicación.** En el _SQL Editor_ de Supabase ejecuta (cambia la contraseña):

   ```sql
   create role powersync_role with replication bypassrls login password '<contraseña-larga>';
   grant usage on schema public to powersync_role;
   grant select on all tables in schema public to powersync_role;
   alter default privileges in schema public grant select on tables to powersync_role;
   ```

   La publicación `powersync` ya la crea la migración `20261211000004_items.sql`.

3. **Conexión a la base.** En la instancia → _Database connections_: host `db.<ref>.supabase.co`, puerto 5432, base `postgres`, usuario `powersync_role`, esa contraseña, SSL en `verify-full`. Si el panel avisa que el host solo tiene IPv6, usa la cadena de conexión que Supabase muestre como compatible (_Connect → Direct / Session pooler_).
4. **Autenticación de clientes.** En la instancia → _Client Auth_: activa **Use Supabase Auth**, agrega `authenticated` en **JWT Audience** y pulsa **Save and Deploy**. PowerSync agrega la audiencia solo cuando reconoce la conexión estándar `db.<ref>.supabase.co`; con la cadena del pooler hay que ponerla a mano, o verás `PSYNC_S2105 Unexpected "aud" claim value`. Si aparece `PSYNC_S2101` (no encuentra la llave), agrega también **JWKS URI** `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`.
5. **Sync Streams.** En la instancia → _Sync Streams_ pega el contenido de `powersync/sync-streams.yaml` y pulsa **Deploy**. Si el validador marca algún error de sintaxis, avísame con el mensaje: es la parte que no pude validar sin tu instancia.
6. Copia la URL de la instancia a `.env` como `EXPO_PUBLIC_POWERSYNC_URL`.

Límites del plan gratuito (ADR 0002): 50 conexiones simultáneas, 2 GB sincronizados al mes y desaprovisionamiento si la instancia pasa 7 días sin actividad (si ocurre, vuelve a desplegar desde el panel).

## 3. EAS Build (development build, sin Mac)

```bash
npx eas-cli@latest login
npx eas-cli@latest init                      # enlaza el proyecto y escribe el projectId en app.json
npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_URL --value <url> --environment development --visibility plaintext
npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon> --environment development --visibility plaintext
npx eas-cli@latest env:create --name EXPO_PUBLIC_POWERSYNC_URL --value <url> --environment development --visibility plaintext
npx eas-cli@latest build --profile development --platform android
```

- **Android:** al terminar, EAS da un enlace/QR para descargar el `.apk` e instalarlo (permite "instalar apps de origen desconocido").
- **iOS:** requiere cuenta de Apple Developer de pago. Registra cada iPhone con `npx eas-cli@latest device:create` y luego `build --profile development --platform ios`.
- Después de instalar el build: `npm start` en la laptop y abre la app en el celular (misma red Wi‑Fi, o `npx expo start --tunnel`).

Las variables `EXPO_PUBLIC_*` terminan dentro de la app: son valores públicos por diseño (URL y llave anon). La seguridad la dan las RLS, no el secreto de estas llaves.
