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
2. El conector de PowerSync entrega ese JWT al servicio (`fetchCredentials`) y abre un stream de lectura.
3. El servicio replica Postgres y, según las Sync Streams, envía al dispositivo solo las filas de los hogares del usuario. El SDK las materializa en SQLite.
4. La UI **siempre** lee de SQLite (consultas reactivas) y **siempre** escribe en SQLite. Cada escritura entra en la cola `ps_crud` en la misma transacción.
5. Con red, el conector (`uploadData`) toma lotes de la cola y los aplica en Supabase vía PostgREST **con el JWT del usuario**, de modo que las RLS de Postgres validan cada escritura.
6. Postgres aplica la política de conflictos (triggers, [ADR 0003](adr/0003-conflictos.md)); el cambio resultante vuelve por el stream a todos los clientes, incluido el que lo originó.
7. Sin red, los pasos 4 funcionan igual; la cola crece y la UI muestra "N cambios pendientes". Al reconectar se vacía (5, 6).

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
