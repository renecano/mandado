# Arquitectura

## Componentes

```mermaid
flowchart LR
  subgraph Device["Dispositivo (iOS / Android)"]
    UI["UI Expo Router + React Native"]
    SQL[("SQLite local (op-sqlite)")]
    PS["PowerSync SDK"]
    Q[["Cola de escrituras ps_crud"]]
    SS["expo-secure-store (sesión)"]
    UI -- "lee (useQuery reactivo)" --> SQL
    UI -- "escribe" --> SQL
    SQL --- Q
    PS --- SQL
    UI --- SS
  end
  subgraph Cloud["Nube"]
    SA["Supabase Auth (OTP por correo)"]
    PG[("Postgres + RLS")]
    PSS["PowerSync Service (Sync Streams)"]
    PR["PostgREST (API de Supabase)"]
  end
  UI -- "signInWithOtp / verifyOtp" --> SA
  SA -- "JWT" --> PS
  PS -- "descarga de cambios (stream)" --- PSS
  PSS -- "replicación lógica (WAL)" --> PG
  PS -- "subida de la cola (JWT del usuario)" --> PR
  PR --> PG
```

## Flujo de sincronización

1. El usuario inicia sesión con OTP; Supabase devuelve un JWT que se guarda en `expo-secure-store`.
2. El conector de PowerSync entrega ese JWT al servicio (`fetchCredentials`) y abre un stream de lectura por WebSocket ([ADR 0002](adr/0002-offline-sync.md#transporte-del-sync-websocket-2026-12-13)).
3. El servicio replica Postgres y, según las Sync Streams, envía al dispositivo solo las filas de los hogares del usuario. El SDK las materializa en SQLite.
4. La UI **siempre** lee de SQLite (consultas reactivas) y **siempre** escribe en SQLite. Cada escritura entra en la cola `ps_crud` en la misma transacción.
5. Con red, el conector (`uploadData`) toma lotes de la cola y los aplica en Supabase vía PostgREST **con el JWT del usuario**, de modo que las RLS de Postgres validan cada escritura.
6. Postgres aplica la política de conflictos (triggers, [ADR 0003](adr/0003-conflictos.md)); el cambio resultante vuelve por el stream a todos los clientes, incluido el que lo originó.
7. Sin red, los pasos 4 funcionan igual; la cola crece y la UI muestra "N cambios pendientes". Al reconectar se vacía (5, 6).

## Sesión y datos locales

La app no depende de tener sesión para abrirse: depende de saber de quién son los datos del teléfono.

| Situación                                     | Qué pasa                                                                                                                                                 |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Abrir sin red con el token vencido            | Se abre al instante con los datos locales. Supabase refresca el token cuando vuelve la red (puede tardar hasta 30 s, o al volver la app a primer plano). |
| La sesión se revoca o el refresh es rechazado | La persona sigue viendo y editando sus datos; un aviso ofrece volver a iniciar sesión. Nada se borra.                                                    |
| Vuelve a entrar la misma cuenta               | La cola pendiente se sube en orden.                                                                                                                      |
| Entra otra cuenta y hay cambios sin subir     | Pantalla de confirmación: cancelar (se conservan) o descartarlos. Mientras tanto no se muestran datos de ninguna de las dos.                             |
| Cerrar sesión a propósito                     | Cierra solo este teléfono (aunque no haya red) y borra los datos locales; avisa antes si hay cambios sin subir.                                          |

El uploader solo envía la cola si hay una sesión vigente **del dueño de la base local**. Sin ella, `supabase-js` mandaría la llave anónima, el servidor rechazaría la escritura por permisos y el cambio se perdería. Además, una respuesta 401 nunca se considera un error definitivo.

## Seguridad en dos capas

| Capa            | Protege                                | Dónde                                    |
| --------------- | -------------------------------------- | ---------------------------------------- |
| RLS de Postgres | Escrituras y lecturas directas vía API | `supabase/migrations`, probado con pgTAP |
| Sync Streams    | Qué filas llegan a cada dispositivo    | `powersync/sync-streams.yaml`            |

Ambas usan la misma regla: "el usuario es miembro del hogar". Las operaciones de gestión (miembros, invitaciones) solo las puede hacer el `owner`, y se hacen mediante funciones `SECURITY DEFINER` con validación explícita (aceptar una invitación necesita saltarse RLS porque el usuario aún no es miembro).

## Estructura del código

```
src/app/        rutas (Expo Router)
src/features/   pantallas y lógica por dominio (auth, households, invites, items)
src/lib/        supabase, powersync, i18n, tema, utilidades puras
supabase/       migrations/, tests/ (pgTAP), config.toml
powersync/      sync-streams.yaml
docs/           arquitectura, modelo de datos, ADRs, resultados
scripts/        evidencia medida (latencia, offline)
```
