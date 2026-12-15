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
5. **Correo con SMTP propio (Resend). Es obligatorio, no opcional.** En el plan gratuito de Supabase no se pueden cambiar las plantillas de correo sin SMTP propio, y el SMTP integrado solo envía 2 correos por hora. La app inicia sesión con un código de 6 dígitos que va en esa plantilla. Se usa Resend con el subdominio `mail.renecano.com`:

   1. En <https://resend.com> → _Domains_ → _Add Domain_ → escribe `mail.renecano.com`, región cercana (us-east-1 está bien).
   2. Resend muestra registros DNS (DKIM, SPF y MX de retorno). Agrégalos en el panel DNS de `renecano.com`, tal cual. Si el DNS está en Cloudflare, deja los CNAME en "solo DNS" (nube gris, sin proxy). Pulsa _Verify DNS Records_; puede tardar de minutos a unas horas.
   3. _API Keys_ → _Create API Key_ → permiso **Sending access**, dominio `mail.renecano.com`. Copia la llave (solo se muestra una vez; no la subas al repo).
   4. En Supabase → _Authentication → Emails → SMTP Settings_ → activa _Enable custom SMTP_ y llena: **Sender email** una dirección de `mail.renecano.com` (por ejemplo `hola@mail.renecano.com`), **Sender name** `Mandado`, **Host** `smtp.resend.com`, **Port** `465`, **Username** `resend`, **Password** la llave del paso 3. Guarda.
   5. En _Authentication → Rate Limits_ deja _Rate limit for sending emails_ en **30** por hora. `supabase/config.jsonc` ya declara `email_sent: 30` para que `config push` lo aplique.
   6. Los datos del SMTP (contraseña incluida) se capturan en el panel y **no** van en el repo. `npx supabase config push` deja intactas las propiedades que `config.jsonc` no declara.
   7. En Resend, en la configuración del dominio, deja desactivados el seguimiento de clics y de aperturas: reescribirían el enlace del correo y Supabase lo desaconseja con SMTP propio.

   Para probarlo, pide un código desde la pantalla de inicio de sesión: debe llegar de `Mandado <hola@mail.renecano.com>` y no de Supabase.

## 1b. Firebase (push en Android, Fase 2)

Android no entrega notificaciones sin FCM. Son tres archivos/credenciales distintos; ninguno va al repo:

1. <https://console.firebase.google.com> → _Add project_ → nombre `mandado` → Google Analytics puede ir apagado.
2. Dentro del proyecto: ícono de engrane → _Project settings_ → pestaña _General_ → _Your apps_ → ícono de Android → **Android package name** `mx.mandado.app` → _Register app_ → _Download google-services.json_. Sáltate los pasos siguientes del asistente.
3. Súbelo a EAS como variable de archivo (así no queda en el repo):

   ```bash
   npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment development --visibility sensitive
   ```

   (Si prefieres, déjalo en la raíz del repo como `google-services.json`: está en `.gitignore` y `app.config.js` lo toma.)

4. Llave de cuenta de servicio para que Expo pueda enviar: en Firebase → _Project settings_ → pestaña _Service accounts_ → _Generate new private key_ → se descarga un `.json`. **Es un secreto: no lo subas al repo ni lo pegues en chats.**
5. Súbela a Expo: en <https://expo.dev> → proyecto `mandado` → _Credentials_ → _Android_ → identificador `mx.mandado.app` → _FCM V1 service account key_ → _Add a service account key_ → sube el `.json` del paso 4. (Por consola: `npx eas-cli@latest credentials` → Android → _Google Service Account_ → _Manage your Google Service Account Key for Push Notifications (FCM V1)_.)
6. Borra el `.json` de tu carpeta de descargas cuando termines.

## 1c. Despertador de avisos (Fase 2, una vez)

La migración `20261215000011_push_notifications.sql` programa un trabajo de `pg_cron` que, cuando hay avisos vencidos, llama a la Edge Function `send-notifications`. La URL y la llave de esa llamada se guardan en Vault (no en el repo, porque cambian por entorno):

1. Despliega la función (lo hace quien administra el proyecto, con la sesión de `supabase login`):

   ```bash
   npx supabase functions deploy send-notifications --use-api --project-ref <ref-del-proyecto>
   ```

2. En Supabase → _SQL Editor_ → _New query_ pega esto, cambiando solo `<ANON_KEY>` por la llave **anon / publishable** de _Project Settings → API_ (la misma de `EXPO_PUBLIC_SUPABASE_ANON_KEY`), y pulsa _Run_:

   ```sql
   select vault.create_secret(
     'https://<ref-del-proyecto>.supabase.co/functions/v1/send-notifications', 'push_function_url');
   select vault.create_secret('<ANON_KEY>', 'push_function_key');
   ```

   Si más adelante cambias la llave: _Project Settings → Vault_ → editar el secreto `push_function_key`.

3. Comprueba que corre: _Database → Cron Jobs_ muestra `mandado-dispatch-notifications` cada 30 segundos, y _Edge Functions → send-notifications → Logs_ muestra una línea `dispatch` cuando hay avisos.

Sin los dos secretos el despertador simplemente no hace nada (la base y la app siguen funcionando).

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
