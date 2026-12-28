# ADR 0013: app web instalable, con Neon y servidor propio

- Estado: aceptada (2026-12-27)
- Cambia: [ADR 0010](0010-distribucion-personal.md) (la forma de usarla es la web, ya no el APK) y convive con la demo del [ADR 0012](0012-demo-web.md)

## Contexto

La app nació para el celular, pero en iPhone instalarla exige pagar la cuenta de desarrollador de Apple, y René no tiene Android: no podía usar su propia app. Pidió una versión web en Vercel, que se use desde el teléfono como GymGuía, y con Neon si se podía. Es para su casa, no para venderla.

## Decisión

La misma app, exportada para web e instalable en la pantalla de inicio, con un servidor pequeño en el mismo proyecto de Vercel y la base en Neon.

| Pieza             | Android (como estaba)     | App web                                                                                  |
| ----------------- | ------------------------- | ---------------------------------------------------------------------------------------- |
| Pantallas, lógica | `src/`                    | Las mismas, con react-native-web                                                         |
| Base local        | op-sqlite                 | SQLite en WebAssembly sobre OPFS: abre y se edita sin señal                              |
| Postgres          | Supabase                  | Neon, con las **mismas migraciones** (RLS, triggers, RPC) más `server/migrations`        |
| Cuentas           | Supabase Auth, con código | `server/auth.ts`: correo y contraseña                                                    |
| Escrituras        | PostgREST                 | `server/postgrest.ts`, el mismo que usa la demo; corre como `authenticated` y RLS decide |
| Sincronización    | PowerSync Cloud           | `server/sync.ts`, que habla el protocolo de PowerSync                                    |
| Tickets           | ML Kit                    | Tesseract dentro del navegador, como en GymGuía; la foto no sale del teléfono            |
| Avisos push       | Expo y FCM                | No hay                                                                                   |

### Por qué no seguir con Supabase y PowerSync Cloud

El plan gratis de PowerSync apaga la instancia tras 7 días sin uso, y son tres servicios que cuidar. Neon se duerme y despierta solo.

### Cuentas

No se mandan correos, así que no hay código ni recuperación automática. La **primera** cuenta se crea libremente; las demás necesitan una invitación vigente a un hogar, y entran a él al registrarse. Así un desconocido con la dirección no puede registrarse. Si alguien olvida su contraseña: `DATABASE_URL=… npm run pwa:password -- correo@ejemplo.com`.

### Sincronización sin memoria

Una función de Vercel no recuerda nada entre peticiones. En lugar de llevar un historial de cambios, el servidor parte lo que ve cada persona en paquetes (tabla y mes de alta) cuyo nombre incluye el hash de su contenido. Si algo cambia, el teléfono baja solo ese paquete. Un contador que sube con cada escritura dice cuándo volver a mirar; cada teléfono abierto lo consulta una vez por segundo, y cada tres tras un minuto sin cambios.

## Consecuencias

- La sincronización se pausa con la app en segundo plano: ahorra cómputo y evita conexiones muertas en iOS.
- Alcanza para una casa, no para miles de personas: cada cambio vuelve a leer todo lo que ve cada quien.
- Cada flujo dura hasta 4 minutos (Vercel corta a los 5) y el teléfono se reconecta solo.
- En iPhone, un enlace de invitación abre Safari, no la app instalada. El código también se puede escribir a mano.
- La lectura de tickets **no** se ha medido con tickets reales; siempre se revisa antes de guardar.

## Cómo correrla

```bash
npm run pwa:build                                  # genera pwa/.vercel/output/
DATABASE_URL=postgres://… npm run pwa:serve        # http://localhost:4174
DATABASE_URL=postgres://… npm run pwa:e2e          # dos teléfonos, contra una base VACÍA
```

En Vercel es un proyecto aparte de la demo, con `pwa` como directorio raíz y Neon conectado. Las migraciones se aplican al publicar en producción.
