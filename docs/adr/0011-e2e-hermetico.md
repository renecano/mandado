# ADR 0011: E2E hermético con Supabase local y PowerSync autoalojado

- Estado: aceptada (2026-12-17)

## Contexto

El E2E con Maestro corría contra los servicios reales de desarrollo (Supabase `mandado-dev` y PowerSync Cloud). Eso tiene tres problemas:

1. Depende de **secretos** del repositorio, incluida la llave `service_role`.
2. Depende de que la instancia de PowerSync Cloud tenga desplegadas las reglas del commit que se prueba. El recorrido con datos (hogar «Casa Demo») falló justo por eso: las reglas del dashboard iban atrás de `powersync/sync-streams.yaml`.
3. Los datos de prueba se mezclan con la base real de desarrollo.

## Decisión

El workflow `E2E (Maestro en emulador)` es **hermético**: levanta todo dentro del runner y no usa ningún secreto.

- **Supabase local** (`supabase start`, solo db, auth y API) con las migraciones del commit.
- **PowerSync autoalojado** (imagen oficial `journeyapps/powersync-service`, edición abierta) con las reglas `powersync/sync-streams.yaml` del mismo commit y la configuración `powersync/self-hosted/service.yaml`; se levanta con `scripts/ci-powersync-up.sh`.
- La app compilada apunta a `http://127.0.0.1:54321` y `:8080`; el emulador llega a ellos con `adb reverse`. El tráfico en claro (`usesCleartextTraffic`) solo se habilita con `E2E_CLEARTEXT=1` en el prebuild (plugin `withE2ECleartext`), nunca en `eas.json` ni `app.json`; una prueba lo verifica.
- La cuenta y el hogar «Casa Demo» se siembran con `scripts/e2e-users.ts` contra el Supabase local.
- Las mediciones de latencia y aislamiento **no** se mezclan con esto: el workflow de mediciones sigue contra los servicios reales, porque lo que miden es la red y el servicio de verdad.

## Diferencias con PowerSync Cloud (lo que este E2E no prueba)

| Aspecto           | Cloud (uso real)                                   | Autoalojado (E2E)                                                           |
| ----------------- | -------------------------------------------------- | --------------------------------------------------------------------------- |
| Reglas de sync    | Se pegan en el dashboard y se despliegan a mano    | Se leen del archivo del commit (`sync_config.path`)                         |
| Almacenamiento    | Administrado por el servicio                       | Postgres (base `powersync_storage`), no el almacenamiento propio de la nube |
| Autenticación JWT | Claves de Supabase (JWKS) configuradas en el panel | `client_auth.jwks_uri` apuntando al JWKS del Supabase local (claves ES256)  |
| Publicación       | La administra el panel o la configuras tú          | Se crea `powersync` para todas las tablas en el script                      |
| Red               | TLS y CDN                                          | HTTP local; no mide latencia ni TLS                                         |

Consecuencia: el E2E demuestra que **las reglas del repositorio y la app funcionan juntas**, no que la instancia de la nube esté configurada igual. Para eso existe el paso manual de desplegar las reglas ([PENDIENTES_RENE.md](../PENDIENTES_RENE.md), paso 1) y las mediciones contra la nube.

## Alternativas consideradas

- **Seguir contra la nube y desplegar las reglas desde CI:** requiere un token de administración de PowerSync como secreto y deja el estado compartido entre corridas.
- **Un proyecto de Supabase y una instancia de PowerSync de prueba aparte:** sigue necesitando secretos y administración manual; no es reproducible por cualquiera que clone el repo.
- **Probar solo con Supabase y sin sincronización:** no sirve: la app lee de SQLite local, sin PowerSync no hay datos en pantalla.

## Consecuencias

- Cualquiera con un fork puede correr el E2E completo sin credenciales.
- El tiempo de la corrida sube por levantar los contenedores (alrededor de 1 minuto) y por la caché del APK, que se invalida si cambia el código de la app.
- Si la imagen `latest` de PowerSync cambia su configuración, el E2E puede romperse sin que cambie el repositorio; fijar la versión es una mejora pendiente si eso ocurre.
