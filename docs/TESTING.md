# Pruebas

| Qué                                         | Comando                    | Dónde corre                       |
| ------------------------------------------- | -------------------------- | --------------------------------- |
| Componentes, navegación y lógica (Jest)     | `npm test`                 | Local y CI                        |
| Datos con SQLite real y SDK de PowerSync    | `npm run test:data`        | Local y CI                        |
| Base de datos (RLS, triggers, RPC) en pgTAP | `supabase test db`         | CI (necesita Docker)              |
| Integración de la subida contra PostgREST   | `npm run test:integration` | CI (necesita Supabase local)      |
| Mediciones contra servicios reales          | `npm run bench:*`          | Manual; ver [RESULTS](RESULTS.md) |

Las pruebas pesadas (E2E con emulador y mediciones) no corren en la laptop de desarrollo: van en GitHub Actions.

## Una prueba intermitente (2026-12-15)

**Qué pasó.** `SignIn › rechaza un correo inválido sin llamar al servidor` falló una sola vez, en la primera corrida completa después de cambiar `jest.config.js` (caché de transformación fría, 22 suites en paralelo, laptop de 8 GB con poca memoria libre). No se guardó el mensaje de error.

**Qué se intentó para reproducirla.** 10 corridas del archivo con dos procesos de Jest a la vez, 6 más con `--no-cache`, y 2 corridas completas con la caché vacía y `--maxWorkers=4`: las 18 pasaron. Tampoco hay estado compartido entre pruebas (`jest.clearAllMocks` en `beforeEach`, un módulo por archivo) ni temporizadores falsos en ese archivo.

**Causa más probable (no confirmada).** `findByText`, `findBy*` y `waitFor` esperan 1 s por defecto. Con la máquina saturada, el primer render de la suite puede cargar y transformar módulos perezosos de React Native dentro de esa ventana. Es el único punto del archivo que depende del reloj.

**Qué se hizo.** `jest.setup.ts` sube ese límite a 5 s para toda la suite. Esperar más no retrasa las pruebas que pasan, porque la espera termina cuando se cumple la condición; solo cambia cuánto aguanta una máquina cargada antes de declarar fallo.

**Si vuelve a ocurrir.** Guarda el mensaje completo (`npx jest <archivo> --ci`) antes de repetirlo, y agrégalo aquí. Si falla con el límite en 5 s, la causa es otra y hay que investigarla.

## Pruebas pesadas (GitHub Actions, manuales)

La laptop de desarrollo tiene 8 GB y no corre emuladores ni mediciones largas, así que estas pruebas viven en workflows que se lanzan a mano (**Actions → el workflow → Run workflow**). Solo se ejecutan si quien los lanza es la persona dueña del repositorio, y nunca en pull requests.

| Workflow                    | Qué hace                                                                                                                                                                                                                                                                                                        | Salida                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `E2E (Maestro en emulador)` | **Hermético**: levanta Supabase local y PowerSync autoalojado con las reglas del commit (sin secretos; ver [ADR 0011](adr/0011-e2e-hermetico.md)), compila la app con `EXPO_PUBLIC_E2E=1`, corre `.maestro/*.yaml` en un emulador de Android 14 (claro, luego oscuro) y termina borrando la cuenta desde la app | Artefacto `e2e-capturas-y-reporte` con capturas, reporte JUnit y video |
| `Mediciones (WebSocket)`    | `bench:latency`, `bench:offline` y `check:isolation` contra el proyecto de desarrollo                                                                                                                                                                                                                           | Artefacto `resultados-mediciones` (JSON)                               |

**Secretos del repositorio, solo para `Mediciones (WebSocket)`** (el E2E ya no los usa) (Settings → Secrets and variables → Actions): `MANDADO_SUPABASE_URL`, `MANDADO_SUPABASE_ANON_KEY`, `MANDADO_POWERSYNC_URL` y `MANDADO_SUPABASE_SERVICE_ROLE_KEY`. La llave `service_role` solo la usan los scripts para crear y borrar cuentas de prueba (`@example.test`); nunca entra en una app. Riesgo asumido: quien pueda editar workflows en el repositorio podría usarla; el repositorio es público, pero los secretos no llegan a _forks_ ni a pull requests, y estos workflows solo corren a mano y para la persona dueña. Una prueba (`e2eConfig.node-test.ts`) verifica esas condiciones.

**Por qué hay una entrada con contraseña en las pruebas E2E.** Maestro no puede leer el correo con el código. El interruptor `EXPO_PUBLIC_E2E=1` se fija al compilar y solo lo pone el workflow; ni `eas.json` ni `app.json` lo tienen (también se prueba). En la app que se instala esa puerta no existe.

**Límites del E2E.** Es un emulador x86_64 en un runner compartido: sirve para el recorrido y las capturas, no para rendimiento. El escaneo de tickets con la cámara no se puede automatizar en el emulador (se prueba que la pantalla abre; el OCR se evalúa con fotos reales, ver [EVALUACION_TICKETS.md](EVALUACION_TICKETS.md)).
