/**
 * Prueba offline: N operaciones sin conexión en el cliente A (mientras B sigue en línea y
 * también escribe), reconexión y verificación de 0 pérdidas y estado final idéntico en A, B
 * y el servidor. Incluye los tres escenarios de conflicto del ADR 0003 contra servicios reales.
 * Uso: npm run bench:offline
 */
import { writeFileSync } from 'node:fs';

import {
  addItem,
  clearBought,
  incrementQuantity,
  restoreItem,
  setBought,
  softDeleteItem,
  updateItem,
} from '../src/data/itemsRepo';
import { Client, environmentInfo, Harness, loadEnv, sleep } from './lib/harness';

const OFFLINE_ADDS = Number(process.env.OFFLINE_ADDS ?? 40);
/** Sumas por cliente sobre el mismo artículo. */
const SUMS = 5;

type Check = { name: string; ok: boolean; detail?: string };
const checks: Check[] = [];
const check = (name: string, ok: boolean, detail?: string) => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const COLS =
  'id,list_id,household_id,name,quantity,unit,category,note,status,added_by,bought_by,bought_at,deleted_at';

function normalize(rows: Record<string, unknown>[]) {
  return rows
    .map((r) => {
      const o: Record<string, unknown> = {};
      for (const c of COLS.split(',')) {
        let v = r[c] ?? null;
        if ((c === 'bought_at' || c === 'deleted_at') && typeof v === 'string')
          v = new Date(v).getTime();
        if (c === 'quantity') v = Number(v);
        o[c] = v;
      }
      return o;
    })
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

async function localState(c: Client, listId: string) {
  const rows = await c.db.getAll<Record<string, unknown>>(
    `SELECT ${COLS} FROM items WHERE list_id = ?`,
    [listId],
  );
  return normalize(rows);
}

async function main() {
  const env = loadEnv();
  const h = new Harness(env);
  try {
    const ana = await h.createUser('a');
    const beto = await h.createUser('b');
    const A = await h.client('A', ana);
    const B = await h.client('B', beto);
    const { householdId, listId } = await h.createHouseholdWithMember(A, B);
    await A.connect();
    await B.connect();
    await A.waitFor('SELECT id FROM lists WHERE id = ?', [listId], (r) => r.length > 0);
    await B.waitFor('SELECT id FROM lists WHERE id = ?', [listId], (r) => r.length > 0);
    const base = { listId, householdId };

    // ---- Estado inicial sincronizado: 30 artículos
    const seed: string[] = [];
    for (let i = 0; i < 30; i++) {
      seed.push(
        await addItem(A.db, { ...base, userId: ana.id, name: `Semilla ${i}`, quantity: 2 }),
      );
    }
    await A.waitForQueueEmpty();
    await B.waitFor('SELECT id FROM items WHERE list_id = ?', [listId], (r) => r.length >= 30);

    // ---- A pierde la conexión
    await A.disconnect();
    const ops: string[] = [];
    const t0 = Date.now();

    // 40 altas
    const aAdded: string[] = [];
    for (let i = 0; i < OFFLINE_ADDS; i++) {
      aAdded.push(
        await addItem(A.db, { ...base, userId: ana.id, name: `Offline A ${i}`, quantity: 1 }),
      );
      ops.push('add');
    }
    // 10 palomeos, 10 ediciones de cantidad, 5 borrados lógicos (artículos 5..29 de la semilla, distintos entre sí)
    for (let i = 5; i < 15; i++) {
      await setBought(A.db, seed[i]!, true, ana.id);
      ops.push('toggle');
    }
    for (let i = 15; i < 25; i++) {
      await updateItem(A.db, seed[i]!, { quantity: 20 + i });
      ops.push('edit');
    }
    for (let i = 25; i < 30; i++) {
      await softDeleteItem(A.db, seed[i]!);
      ops.push('delete');
    }

    // Conflictos (A offline; B en línea llega primero al servidor)
    const [c1, c2, c3, c4, c5] = seed as [string, string, string, string, string];
    await setBought(A.db, c1, true, ana.id); // E1: ambos palomean
    await setBought(A.db, c2, true, ana.id);
    await updateItem(A.db, c3, { name: 'Editado por A' }); // E2: A edita, B borra
    await updateItem(A.db, c4, { quantity: 7 }); // E3: ambos editan la cantidad; A llega después
    await updateItem(A.db, c5, { note: 'nota de A' }); // campos distintos: A nota, B cantidad
    ops.push('conflict', 'conflict', 'conflict', 'conflict', 'conflict');
    // E4: ambos suman cantidad sobre los mismos artículos (además de palomearlos)
    for (let i = 0; i < SUMS; i++) {
      await incrementQuantity(A.db, c1, 1);
      ops.push('sum');
    }
    await incrementQuantity(A.db, c2, 0.5);
    ops.push('sum');
    const aPending = await A.pending();

    // ---- Mientras tanto B (en línea) escribe
    const bAdded: string[] = [];
    for (let i = 0; i < 10; i++) {
      bAdded.push(
        await addItem(B.db, { ...base, userId: beto.id, name: `En línea B ${i}`, quantity: 3 }),
      );
    }
    await setBought(B.db, c1, true, beto.id);
    await setBought(B.db, c2, true, beto.id);
    await softDeleteItem(B.db, c3);
    await updateItem(B.db, c4, { quantity: 9 });
    await updateItem(B.db, c5, { quantity: 6 });
    for (let i = 0; i < SUMS; i++) await incrementQuantity(B.db, c1, 2);
    await incrementQuantity(B.db, c2, 1);
    await B.waitForQueueEmpty();
    // Espera a que el servidor tenga lo de B antes de que A reconecte (orden de llegada conocido).
    await sleep(2000);

    // ---- Reconexión de A
    const tReconnect = performance.now();
    await A.connect();
    await A.waitForQueueEmpty();
    const uploadMs = performance.now() - tReconnect;

    // ---- Convergencia: esperar a que A y B vean el mismo estado que el servidor
    const serverState = async () => {
      const { data, error } = await h.admin.from('items').select(COLS).eq('list_id', listId);
      if (error) throw new Error(error.message);
      return normalize(data as Record<string, unknown>[]);
    };
    let converged = false;
    let convergenceMs = 0;
    const tc = performance.now();
    while (performance.now() - tc < 60_000) {
      const [s, a, b] = [
        await serverState(),
        await localState(A, listId),
        await localState(B, listId),
      ];
      if (JSON.stringify(s) === JSON.stringify(a) && JSON.stringify(s) === JSON.stringify(b)) {
        converged = true;
        convergenceMs = performance.now() - tReconnect;
        break;
      }
      await sleep(250);
    }

    const [S, a, b] = [
      await serverState(),
      await localState(A, listId),
      await localState(B, listId),
    ];
    check('A, B y el servidor terminan con estado idéntico', converged, `${S.length} filas`);
    check('cola de A vacía tras reconectar', (await A.pending()) === 0);
    check(
      'ninguna escritura descartada por el servidor',
      A.dropped.length + B.dropped.length === 0,
      `${A.dropped.length + B.dropped.length} descartadas`,
    );

    const byId = new Map(S.map((r) => [String(r.id), r]));
    // 0 pérdidas: todas las altas offline de A y las de B existen en servidor, A y B
    const missing = [...aAdded, ...bAdded].filter((id) => !byId.has(id));
    check(
      `0 pérdidas: ${aAdded.length} altas offline de A + ${bAdded.length} de B presentes`,
      missing.length === 0,
      `${missing.length} faltan`,
    );
    const inB = new Set(b.map((r) => String(r.id)));
    const inA = new Set(a.map((r) => String(r.id)));
    check(
      'las altas de A llegaron a B y las de B a A',
      aAdded.every((id) => inB.has(id)) && bAdded.every((id) => inA.has(id)),
    );

    // Operaciones no conflictivas aplicadas
    check(
      'palomeos offline aplicados (10)',
      seed
        .slice(5, 15)
        .every((id) => byId.get(id)?.status === 'bought' && byId.get(id)?.bought_by === ana.id),
    );
    check(
      'ediciones de cantidad offline aplicadas (10)',
      seed.slice(15, 25).every((id, k) => byId.get(id)?.quantity === 20 + 15 + k),
    );
    check(
      'borrados offline aplicados (5)',
      seed.slice(25, 30).every((id) => byId.get(id)?.deleted_at !== null),
    );

    // Escenarios del ADR 0003 con servicios reales
    check(
      'E1 palomeo simultáneo: gana quien llegó primero (B)',
      byId.get(c1)?.bought_by === beto.id && byId.get(c2)?.bought_by === beto.id,
    );
    check(
      'E2 editar vs borrar: queda borrado (la edición de A se guarda en la fila oculta)',
      byId.get(c3)?.deleted_at !== null && byId.get(c3)?.name === 'Editado por A',
    );
    check('E3 cantidad simultánea: gana el último en llegar (A=7)', byId.get(c4)?.quantity === 7);
    check(
      'E3 campos distintos no se pisan (nota de A y cantidad de B)',
      byId.get(c5)?.note === 'nota de A' && byId.get(c5)?.quantity === 6,
    );

    check(
      `E4 sumas concurrentes: sobreviven las ${SUMS * 2} sumas (2 + ${SUMS}·1 + ${SUMS}·2)`,
      byId.get(c1)?.quantity === 2 + SUMS * 1 + SUMS * 2,
      `cantidad final ${String(byId.get(c1)?.quantity)}`,
    );
    check(
      'E4 sumas con decimales (2 + 0.5 + 1)',
      byId.get(c2)?.quantity === 3.5,
      `cantidad final ${String(byId.get(c2)?.quantity)}`,
    );

    // Deshacer un borrado ya sincronizado, con una edición de otra persona en medio
    const undo = seed[29]!; // A lo borró sin conexión; el borrado ya está en el servidor
    await updateItem(B.db, undo, { note: 'editado mientras estaba borrado' });
    await B.waitForQueueEmpty();
    await restoreItem(A.db, undo);
    await A.waitForQueueEmpty();
    await B.waitFor<{ deleted_at: string | null }>(
      'SELECT deleted_at FROM items WHERE id = ?',
      [undo],
      (r) => r[0]?.deleted_at === null,
    );
    const restored = (await serverState()).find((r) => r.id === undo);
    check(
      'deshacer borrado sincronizado: vuelve visible en B con la edición hecha mientras tanto',
      restored?.deleted_at === null && restored?.note === 'editado mientras estaba borrado',
    );

    // Limpieza de comprados funciona y converge
    const cleared = await clearBought(A.db, listId);
    await A.waitForQueueEmpty();
    await B.waitFor(
      'SELECT id FROM items WHERE list_id = ? AND status = ? AND deleted_at IS NULL',
      [listId, 'bought'],
      (r) => r.length === 0,
    );
    check('limpiar comprados se propaga a B', cleared.length > 0, `${cleared.length} limpiados`);

    const out = {
      environment: environmentInfo(),
      method: {
        seedItems: 30,
        offlineOperationsInA: ops.length,
        offlineBreakdown: ops.reduce<Record<string, number>>(
          (m, o) => ((m[o] = (m[o] ?? 0) + 1), m),
          {},
        ),
        concurrentOnlineOperationsInB: 10 + 5 + SUMS + 1,
        pendingInAAtReconnect: aPending,
      },
      timings: {
        offlineWindowMs: Date.now() - t0,
        reconnectToQueueEmptyMs: Math.round(uploadMs),
        reconnectToIdenticalStateMs: Math.round(convergenceMs),
      },
      checks,
      passed: checks.every((c) => c.ok),
    };
    writeFileSync('docs/results/offline.json', JSON.stringify(out, null, 2) + '\n');
    if (!out.passed) process.exitCode = 1;
  } finally {
    await h.cleanup();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
