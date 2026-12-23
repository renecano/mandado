# ADR 0012: demo web con el servidor dentro de la página

- Estado: aceptada (2026-12-23)

## Contexto

El [ADR 0010](0010-distribucion-personal.md) decidió no publicar la app. Eso dejaba el proyecto sin nada que alguien pudiera probar: solo capturas y un APK que hay que instalar. René pidió el 2026-12-23 que el proyecto quedara desplegado y en su portafolio.

Abrir el servicio real al público no es opción: obligaría a administrar cuentas y datos de desconocidos (justo lo que evita el ADR 0010), y el plan gratuito de PowerSync apaga la instancia tras 7 días sin uso.

## Decisión

Se despliega una **demo**, no el servicio. Son dos teléfonos lado a lado, Ana y Luis, con la app exportada para web y **todo el backend en la memoria de la página**:

| Pieza                     | En la demo                                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Pantallas y lógica        | Las mismas de Android, con react-native-web                                                                       |
| SQLite, cola y sync       | El SDK web de PowerSync, cada teléfono con su base                                                                |
| Postgres                  | [PGlite](https://pglite.dev) (Postgres en WebAssembly) con las **16 migraciones del repo**: RLS, triggers y RPC   |
| PostgREST y Supabase Auth | `demo/server/postgrest.ts` y `DemoServer.ts`: solo lo que la app llama, con el rol y los claims del usuario       |
| Servicio de PowerSync     | `demo/server/syncService.ts`: habla su protocolo; qué recibe cada quien lo decide RLS                             |
| Avisos push               | `claim_notifications()` y el redactor de la Edge Function, dibujados en pantalla en lugar de pasar por Expo y FCM |
| Escáner de tickets        | Un ticket inventado entra como texto de OCR; de ahí en adelante, el lector real                                   |

El código de la app no sabe que es una demo: cambia el transporte (`src/demo/network.ts`) y los módulos nativos que no existen en web, con archivos `.web.ts`. Metro no los incluye en Android.

## Consecuencias

- Nada sale del navegador y nada se guarda: al recargar empieza de cero. No hay cuentas, llaves ni costo de servidor. Una prueba falla si la página pide algo a otro dominio.
- El ADR 0010 sigue vigente para el servicio: no hay registro público ni publicación en tiendas.
- La primera carga descarga Postgres, unos 5 MB comprimidos.
- La demo **no** prueba la latencia ni la red real, ni la cámara, el OCR o FCM. La latencia se mide aparte ([RESULTS.md](../RESULTS.md)).
- Una migración que use algo que PGlite no tenga rompe la demo. `demo/server/demoServer.node-test.ts` lo detecta en CI. `pg_cron`, `pg_net` y Vault son cascarones (`demo/server/bootstrap.ts`).

## Cómo correrla

```bash
npm run demo:build   # genera dist-demo/
npm run demo:serve   # http://localhost:4173
npm run demo:e2e     # recorrido con Playwright
```

En Vercel se compila sola con cada push a `main` (`vercel.json`).
