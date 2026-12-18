# Auditoría de seguridad (2026-12-17)

Alcance: base de datos (tablas, RLS, privilegios, funciones), Edge Function, sync (PowerSync), workflows de GitHub Actions y secretos, y la app. Método: consulta del catálogo de Postgres del proyecto `mandado-dev` en modo solo lectura, revisión de las 16 migraciones, de la función y de los workflows, y pruebas nuevas que dejan lo comprobado como regresión (`supabase/tests/016_security_audit.test.sql`, corre en CI).

## Resumen

| Severidad | Hallazgo                                                                                                      | Estado                                  |
| --------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Baja      | `authenticated` tenía `TRUNCATE` sobre `profiles` (TRUNCATE ignora RLS). La API no expone TRUNCATE            | Corregido (migración 16) y con prueba   |
| Baja      | `anon` podía ejecutar por la API `item_key` y `pick_avatar_color` (funciones puras, sin datos)                | Corregido (migración 16) y con prueba   |
| Baja      | `PUBLIC` conservaba `EXECUTE` sobre funciones de trigger (no invocables por RPC, pero superficie innecesaria) | Corregido (migración 16) y con prueba   |
| Info      | La Edge Function `send-notifications` la puede invocar cualquiera con la llave anon (diseño documentado)      | Riesgo aceptado, ver abajo              |
| Info      | `anon` tenía privilegios sobre secuencias                                                                     | Revocado en la migración 16, con prueba |

No se encontró ninguna tabla sin RLS, ningún privilegio de lectura o escritura de `anon`, ninguna política sin condición, ni funciones `SECURITY DEFINER` sin `search_path` fijo.

## Base de datos

### Tablas y políticas (las 22 de `public`)

- **Todas tienen RLS activada.** La prueba 1 de `016` falla si una migración futura crea una tabla sin ella.
- **`anon` no tiene ningún privilegio** sobre tablas, vistas ni secuencias de `public` (pruebas 2 y 3), y `authenticated` solo tiene select/insert/update/delete (prueba 4).
- Todas las políticas son `to authenticated`; ninguna usa `true` (pruebas 5 y 6).
- Patrón de pertenencia: `is_household_member(household_id)` (definer, `search_path = ''`) para leer; para escribir además se exige que la autoría sea quien llama (`added_by`, `author_id`, `created_by`, `dismissed_by`, `user_id` = `auth.uid()`).
- **Tablas que solo escribe el servidor** (sin políticas de escritura ni permisos de escritura para el cliente): `purchases`, `activity_log`, `notification_outbox`, `push_receipts`, `push_tokens`. Las alimentan triggers y funciones definer.
- **Solo inserción** (no hay UPDATE/DELETE para el cliente): `receipt_lines`, `restock_dismissals`, con guardas de trigger.
- Ownership: cambiar el rol de un miembro o quitar a alguien exige `is_household_owner`; un trigger impide dejar un hogar sin owner (`enforce_last_owner`), y solo `delete_my_account()` salta esa regla, mediante un indicador de transacción (`mandado.erasing`) que un cliente no puede fijar (pgTAP 015).
- Aislamiento entre hogares: 15/15 comprobaciones por sync y por API ([RESULTS.md](RESULTS.md)); las reglas de sync (`powersync/sync-streams.yaml`) son las mismas que las políticas (prueba de consistencia `syncConsistency.node-test.ts`).

### Funciones

- 35 funciones definer (de 52 en `public`); todas con `search_path = ''` (prueba 7).
- **Funciones de uso interno** (`claim_notifications`, `dispatch_notifications`, `release_notifications`, `remove_push_tokens`, `log_activity`, `purge_*`, `due_notification_groups`): solo las ejecuta el servidor (`service_role`/cron). Ninguna persona autenticada puede (prueba 10); tampoco las funciones de trigger (prueba 11).
- **Funciones que sí usa la app** (16): ejecutables solo por `authenticated`, y cada una comprueba `auth.uid()` o la pertenencia dentro de su cuerpo. La prueba 12 fija esa lista.
- **Invitaciones:** el código dura 7 días, se puede revocar y `accept_invitation` limita los intentos por persona (tabla `invitation_attempts`, resultado `rate_limited`) contra la fuerza bruta de códigos de 6 caracteres (32^6 ≈ 10^9 combinaciones).
- **Borrar cuenta:** `delete_my_account()` solo actúa sobre `auth.uid()`; no recibe parámetros.

### Qué cambia la migración 16

- Revoca `EXECUTE` a `PUBLIC` y a `anon` en toda `public` y lo devuelve a `authenticated` solo en las 16 funciones que se usan.
- Revoca `TRUNCATE`, `REFERENCES` y `TRIGGER` a los roles de cliente, y todo a `anon` sobre secuencias.
- Cambia los privilegios por defecto del esquema para que lo nuevo nazca cerrado (cada función de la API se da a `authenticated` de forma explícita). `PUBLIC` no se puede quitar por esquema: lo vigila la prueba (si alguien crea una función sin `revoke`, CI falla).

## Edge Function `send-notifications`

- Solo acepta `POST`. Usa la `service_role` desde las variables de entorno de Supabase (nunca del repo ni del cliente).
- **Riesgo aceptado:** `pg_cron` la despierta con la llave anon (guardada en Vault), así que cualquiera con la llave anon (que va dentro de la app) puede invocarla. No puede mandar nada que no esté en la bandeja (`notification_outbox`, que solo escriben triggers) ni leer datos; lo peor es repartir un poco antes lo vencido o gastar invocaciones. Si esto importara, la mitigación es un secreto compartido en Vault y una cabecera `x-dispatch-secret` que la función verifique; no se hizo porque cambia el contacto entre cron y función y no hay hoy una amenaza que lo justifique.
- Entrada validada: no lee cuerpo ni parámetros del cliente. La respuesta solo trae conteos.
- Los tokens de push inválidos se eliminan cuando Expo los reporta (`DeviceNotRegistered`).

## Secretos y GitHub Actions

- Los secretos `MANDADO_*` solo los usan workflows manuales (`bench.yml`). El E2E ya no usa ninguno (corre contra Supabase y PowerSync locales). Una prueba (`e2eConfig.node-test.ts`) verifica que `e2e.yml` y `bench.yml` solo se disparan a mano y que el E2E no referencia secretos; `ci.yml` (el único con `pull_request` y `push`) no los usa.
- La `service_role` nunca está en EAS ni en el APK; el `.gitignore` excluye `.env` y `google-services.json`.
- El interruptor de entrada con contraseña (`EXPO_PUBLIC_E2E`) y el permiso de `http://` local (`E2E_CLEARTEXT`) no están en ninguna configuración de EAS (prueba).
- La pantalla de medición solo existe en el perfil `measure` (prueba).

## App

- Tokens de sesión en `expo-secure-store` (Keystore de Android); no hay `console.log` de datos personales (solo `warn` de errores técnicos).
- Cerrar sesión y borrar la cuenta eliminan la base SQLite local.
- Las fotos de tickets no se guardan: se leen en el teléfono y se borran al terminar.
- El tráfico va por HTTPS/WSS; el único `http://` permitido es el del E2E, que no llega a ningún build instalable.

## Lo que no cubre esta auditoría

- No hubo prueba de penetración externa ni análisis automático de vulnerabilidades de dependencias en CI (pendiente: activar Dependabot o `npm audit` programado).
- Las políticas de RLS se verifican con pgTAP y por sync, pero no hay _fuzzing_ de la API.
- Supabase y PowerSync gestionan su propia infraestructura (copias, cifrado en reposo); ver [DATOS.md](DATOS.md).
