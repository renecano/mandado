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
