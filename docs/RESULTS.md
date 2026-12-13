# Resultados medidos (Fase 1)

> **Estado: pendiente de ejecución.** Los scripts están escritos y compilan, pero todavía no se han corrido contra servicios reales porque requieren un proyecto de Supabase y una instancia de PowerSync del autor (ver [SETUP](SETUP.md)). Aquí no hay números inventados: este archivo se completa con la salida de `docs/results/*.json`.

## Cómo reproducir

```bash
cp .env.example .env     # llena las 4 variables (la service_role es solo local)
npm run bench:latency    # → docs/results/latency.json
npm run bench:offline    # → docs/results/offline.json
npm run check:isolation  # → docs/results/isolation.json
```

Cada script crea usuarios y un hogar efímeros (`@example.test`) y los borra al terminar. Si una ejecución se interrumpe, `npm run bench:cleanup` borra los restos (solo cuentas `mandado-bench-*@example.test`).

## Método

- **Clientes:** dos clientes headless con `@powersync/node` (SQLite real, mismo SDK de sync que la app) en un mismo proceso y reloj, para evitar sesgo por desfase de relojes.
- **Latencia:** se mide desde justo antes de escribir en el SQLite local de A hasta el primer evento de consulta reactiva en B que ya contiene el cambio. Ruta completa: SQLite A → cola → PostgREST → Postgres → WAL → PowerSync → SQLite B. 5 operaciones de calentamiento descartadas; 100 mediciones por fila; percentiles por rango más cercano.
- **Offline:** A se desconecta, hace operaciones (altas, palomeos, ediciones, borrados y casos de conflicto) mientras B escribe en línea; A reconecta. Se verifica que A, B y el servidor terminan con filas idénticas y que no se perdió ninguna alta.
- **Aislamiento:** una tercera persona ajena no recibe filas por sync ni puede leer o escribir por la API.

## Límites conocidos del método

- Ambos clientes corren en la misma máquina y red: no representa la latencia de dos celulares con datos móviles.
- Cuenta de PowerSync gratuita y Supabase de desarrollo: otras regiones o planes darán otros números.
- La medición de B depende de cuándo la consulta reactiva emite; añade una fracción de milisegundo.

## Latencia de sincronización (A → B)

Pendiente.

## Prueba offline

Pendiente.

## Aislamiento entre hogares

Pendiente.
