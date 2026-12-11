# Configuración de servicios (una sola vez)

Estos pasos requieren tus cuentas; ninguna llave se sube al repo.

## 1. Supabase (proyecto de desarrollo)

1. En <https://supabase.com/dashboard> crea un proyecto (región cercana, p. ej. `us-east-1` o `us-west-1`). Guarda la contraseña de la base de datos.
2. En _Project Settings → API_ copia **Project URL** y la llave **anon / publishable**. Ponlas en `.env` (copiado de `.env.example`) como `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY`. **Nunca** uses la llave `service_role` en la app.
3. Enlaza y aplica migraciones y configuración de auth (plantillas de correo con código):

   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-del-proyecto>
   npx supabase db push
   npx supabase config push
   ```

4. Verifica en _Authentication → Email Templates_ que "Magic Link" y "Confirm signup" muestren `{{ .Token }}` (es el código de 6 dígitos). Si `config push` no los aplicó, pega el contenido de `supabase/templates/otp.html`.
5. Correo en desarrollo: el SMTP integrado de Supabase tiene un límite bajo de correos por hora. Para pruebas con dos celulares alcanza; para uso real configura SMTP propio (_Authentication → SMTP Settings_).

## 2. PowerSync

Se documenta en el bloque de sincronización (`docs/SETUP.md` se amplía ahí).

## 3. EAS Build (development build)

Se documenta al final de la fase.
