/**
 * Latencia de sincronización entre dos clientes: escritura en A → visible en B.
 *
 * El SDK de PowerSync sube la cola como máximo una vez por `crudUploadThrottleMs` (1000 ms por
 * defecto, el mismo valor que usa la app). Por eso se miden dos situaciones por separado:
 * escrituras aisladas (lo habitual al usar la lista) y escrituras seguidas, donde cada una
 * puede esperar esa ventana.
 * Uso: npm run bench:latency   (requiere .env, ver docs/SETUP.md)
 */
import { writeFileSync } from 'node:fs';

import { setBought, updateItem } from '../src/data/itemsRepo';
import { SYNC_OPTIONS } from '../src/data/syncOptions';
import { environmentInfo, Harness, loadEnv, sleep, stats, type Stats } from './lib/harness';

const N = Number(process.env.BENCH_N ?? 100);
const WARMUP = 5;
/** Separación entre escrituras aisladas: mayor que la ventana de subida del SDK. */
const ISOLATED_GAP_MS = 1200;
const BURST_GAP_MS = 30;

type Row = { operation: string; direction: string; spacing: string } & Stats;

/** Ida y vuelta HTTP a Supabase, para poner la latencia de sync en contexto de la red. */
async function roundTrip(url: string, anonKey: string): Promise<Stats> {
  const samples: number[] = [];
  for (let i = -2; i < 20; i++) {
    const t0 = performance.now();
    await (await fetch(`${url}/auth/v1/health`, { headers: { apikey: anonKey } })).text();
    if (i >= 0) samples.push(performance.now() - t0);
  }
  return stats(samples);
}

async function main() {
  const env = loadEnv();
  const h = new Harness(env);
  const results: Row[] = [];
  try {
    const ana = await h.createUser('a');
    const beto = await h.createUser('b');
    const A = await h.client('A', ana);
    const B = await h.client('B', beto);
    const { householdId, listId } = await h.createHouseholdWithMember(A, B);
    await A.connect();
    await B.connect();
    // B ya debe conocer el hogar y la lista antes de medir.
    await B.waitFor('SELECT id FROM lists WHERE id = ?', [listId], (r) => r.length > 0);
    await A.waitFor('SELECT id FROM lists WHERE id = ?', [listId], (r) => r.length > 0);

    const ctx = (who: 'A' | 'B') => ({
      from: who === 'A' ? A : B,
      to: who === 'A' ? B : A,
      user: who === 'A' ? ana.id : beto.id,
    });

    async function measure(
      operation: string,
      who: 'A' | 'B',
      body: (i: number, c: ReturnType<typeof ctx>) => Promise<number>,
      gapMs = ISOLATED_GAP_MS,
    ) {
      const spacing = gapMs === ISOLATED_GAP_MS ? 'aislada' : 'seguida';
      const c = ctx(who);
      const samples: number[] = [];
      for (let i = -WARMUP; i < N; i++) {
        await sleep(gapMs);
        const ms = await body(i, c);
        if (i >= 0) samples.push(ms);
      }
      results.push({
        operation,
        direction: `${who} → ${who === 'A' ? 'B' : 'A'}`,
        spacing,
        ...stats(samples),
      });
      console.log(
        `${operation} ${who} (${spacing}): p50=${stats(samples).p50} ms p95=${stats(samples).p95} ms (n=${samples.length})`,
      );
    }

    const base = { listId, householdId };

    // 1) Agregar artículo: A escribe, B lo ve.
    const added: { A: string[]; B: string[] } = { A: [], B: [] };
    const addItemSample = (ids: string[]) => async (i: number, c: ReturnType<typeof ctx>) => {
      const id = crypto.randomUUID();
      const seen = c.to.waitFor<{ id: string }>(
        'SELECT id FROM items WHERE id = ?',
        [id],
        (r) => r.length > 0,
      );
      const t0 = performance.now();
      await c.from.db.execute(
        `INSERT INTO items (id, list_id, household_id, name, quantity, unit, category, status, added_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, 'pieza', 'otros', 'pending', ?, ?, ?)`,
        [
          id,
          base.listId,
          base.householdId,
          `Artículo ${i}`,
          c.user,
          new Date().toISOString(),
          new Date().toISOString(),
        ],
      );
      const t1 = await seen;
      ids.push(id); // incluye calentamiento: los índices cuadran con i + WARMUP
      return t1 - t0;
    };
    for (const who of ['A', 'B'] as const) {
      await measure('agregar artículo', who, addItemSample(added[who]));
    }

    // 2) Palomear: A marca comprado un artículo que B ya tiene.
    await measure('palomear artículo', 'A', async (i, c) => {
      const id = added.A[i + WARMUP]!;
      const seen = c.to.waitFor<{ status: string }>(
        'SELECT status FROM items WHERE id = ?',
        [id],
        (r) => r[0]?.status === 'bought',
      );
      const t0 = performance.now();
      await setBought(c.from.db, id, true, c.user);
      return (await seen) - t0;
    });

    // 3) Editar cantidad.
    await measure('editar cantidad', 'A', async (i, c) => {
      const id = added.A[i + WARMUP]!;
      const qty = 10 + (i + WARMUP);
      const seen = c.to.waitFor<{ quantity: number }>(
        'SELECT quantity FROM items WHERE id = ?',
        [id],
        (r) => r[0]?.quantity === qty,
      );
      const t0 = performance.now();
      await updateItem(c.from.db, id, { quantity: qty });
      return (await seen) - t0;
    });

    // 4) Escrituras seguidas: la siguiente se hace en cuanto se ve la anterior.
    await measure('agregar artículo', 'A', addItemSample([]), BURST_GAP_MS);

    const dropped = [...A.dropped, ...B.dropped];
    const out = {
      environment: environmentInfo(),
      method: {
        clients: 'dos clientes headless (@powersync/node, SQLite real) en el mismo proceso y reloj',
        syncTransport: SYNC_OPTIONS.connectionMethod,
        operationsPerRow: N,
        warmup: WARMUP,
        measuredFrom: 'justo antes de escribir en SQLite local de A',
        measuredTo: 'primer evento de consulta reactiva en B que ya contiene el cambio',
        path: 'SQLite A → cola → PostgREST → Postgres → WAL → PowerSync → SQLite B',
        isolatedGapMs: ISOLATED_GAP_MS,
        burstGapMs: BURST_GAP_MS,
        crudUploadThrottleMs: 1000,
        reactiveQueryThrottleMs: 30,
        httpRoundTripToSupabaseMs: await roundTrip(env.supabaseUrl, env.anonKey),
      },
      results,
      droppedWrites: dropped.length,
    };
    writeFileSync('docs/results/latency.json', JSON.stringify(out, null, 2) + '\n');
    console.table(results);
    if (dropped.length)
      console.warn(
        'Escrituras descartadas:',
        dropped.map((d) => d.reason),
      );
  } finally {
    await h.cleanup();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
