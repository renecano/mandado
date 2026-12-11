# ADR 0001 — Stack

- Estado: aceptada
- Fecha: 2026-12-11

## Contexto

Mandado es una app móvil (iOS y Android) de lista de compras familiar. El desarrollador trabaja en una laptop Windows de 8 GB de RAM, sin Mac, sin emulador de Android ni Docker local. Las pruebas en dispositivo se hacen con un development build de Expo generado con EAS Build en la nube.

## Decisión

| Capa           | Elección                                                                      | Por qué                                                                                                                                            |
| -------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| App            | Expo SDK 58 (React Native 0.88, React 19.3), TypeScript estricto, Expo Router | Último SDK estable al 2026-12-11 (`npm view expo dist-tags`: `latest` = 58.1.2). Un solo código para iOS y Android; EAS Build compila iOS sin Mac. |
| Backend        | Supabase (Postgres, Auth, RLS, Edge Functions cuando se necesiten)            | Postgres real con RLS declarativa; Auth con OTP por correo; CLI con migraciones versionadas; `supabase start` en CI para pgTAP.                    |
| Offline y sync | PowerSync + SQLite local (ver [ADR 0002](0002-offline-sync.md))               | Ver ADR 0002.                                                                                                                                      |
| Sesión         | `expo-secure-store`                                                           | Almacén cifrado por el sistema (Keychain / Keystore).                                                                                              |
| Tests          | Jest (`jest-expo`) + React Native Testing Library; pgTAP para RLS             | Lógica y componentes en JS; reglas de seguridad donde viven: en Postgres.                                                                          |
| i18n           | `es-MX` por defecto, diccionario propio con estructura lista para `en`        | Ver "Dependencias" abajo.                                                                                                                          |

## Dependencias

Regla: solo las necesarias, cada una justificada aquí o en su propio ADR.

| Paquete                                                                                                                                                                         | Justificación                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `expo`, `react`, `react-native`, `expo-router`, `expo-linking`, `expo-constants`, `expo-status-bar`, `expo-system-ui`, `react-native-safe-area-context`, `react-native-screens` | Base de Expo Router (dependencias requeridas por la plantilla oficial).                                                                                                                                     |
| `expo-secure-store`                                                                                                                                                             | Guardar la sesión de Supabase de forma cifrada.                                                                                                                                                             |
| `@supabase/supabase-js`                                                                                                                                                         | Cliente oficial de Auth y de la API de Postgres (escritura de la cola de subida).                                                                                                                           |
| `@powersync/react-native`, `@powersync/react`, `@op-engineering/op-sqlite`                                                                                                      | Sync offline-first (ADR 0002).                                                                                                                                                                              |
| `expo-dev-client`                                                                                                                                                               | Development build (necesario por el código nativo de `op-sqlite`); no corre en Expo Go.                                                                                                                     |
| `@powersync/common`                                                                                                                                                             | Esquema y tipos del cliente; peer requerido por los SDK de PowerSync.                                                                                                                                       |
| `@powersync/node`, `better-sqlite3`, `tsx` (solo desarrollo)                                                                                                                    | Pruebas contra un SQLite real con el SDK de PowerSync y clientes headless para las mediciones (`scripts/`). `@powersync/node` es solo ESM, por eso esas pruebas usan el runner de Node con `tsx` y no Jest. |
| `jest`, `jest-expo`, `@testing-library/react-native`, `react-test-renderer`                                                                                                     | Tests. `react-test-renderer` queda fijado a la versión exacta de `react`.                                                                                                                                   |
| `eslint`, `eslint-config-expo`, `eslint-config-prettier`, `prettier`                                                                                                            | Calidad de código.                                                                                                                                                                                          |

No se usa librería de i18n externa en la Fase 1: un diccionario tipado con función `t()` cubre es-MX y deja la estructura lista para inglés. Si en el futuro se necesitan plurales complejos, se reevalúa con un ADR.

## Consecuencias

- Las librerías con código nativo (`op-sqlite`) no corren en Expo Go: se requiere development build vía EAS.
- Las pruebas de RLS no corren en la laptop del desarrollador; corren en GitHub Actions.
