// Simula dos clientes SQLite reales (A = Ana, B = Beto) que operan sin conexión y luego
// suben su cola en distinto orden de llegada. Ver docs/adr/0003-conflictos.md.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';

import {
  addItem,
  incrementQuantity,
  restoreItem,
  setBought,
  softDeleteItem,
  updateItem,
} from '../itemsRepo';
import { AppSchema } from '../schema';
import { planWrite } from '../upload';
import { ServerModel, type ServerItem } from '../testing/conflictModel';

const ANA = 'u-ana';
const BETO = 'u-beto';
const LIST = 'list-1';
const HOUSE = 'house-1';

let dirs: string[] = [];
let dbs: PowerSyncDatabase[] = [];

async function newClient(): Promise<PowerSyncDatabase> {
  const dir = mkdtempSync(join(tmpdir(), 'mandado-'));
  dirs.push(dir);
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'c.db', dbLocation: dir },
  });
  await db.init();
  dbs.push(db);
  return db;
}

/** Operaciones pendientes del cliente, ya traducidas a escrituras para el servidor. */
async function pendingWrites(db: PowerSyncDatabase) {
  const batch = await db.getCrudBatch(100);
  const writes = (batch?.crud ?? []).map((c) => planWrite(c)).filter((w) => w !== null);
  await batch?.complete();
  return writes;
}

/** Cliente A y B parten del mismo artículo ya sincronizado. */
async function setup(qty = 2) {
  const a = await newClient();
  const b = await newClient();
  const server = new ServerModel();
  const id = await addItem(a, {
    listId: LIST,
    householdId: HOUSE,
    userId: ANA,
    name: 'Leche',
    quantity: qty,
  });
  const [put] = await pendingWrites(a);
  assert.equal(put?.kind, 'insert');
  const row = (put as { row: Record<string, unknown> }).row;
  const base = {
    ...row,
    status: 'pending',
    bought_by: null,
    bought_at: null,
    deleted_at: null,
    note: null,
  } as unknown as ServerItem;
  server.seed(base);
  // B "descarga" el artículo (inserción local equivalente a lo que bajaría la sync).
  await b.execute(
    `INSERT INTO items (id, list_id, household_id, name, quantity, unit, category, status, added_by, created_at, updated_at)
     VALUES (?, ?, ?, 'Leche', ?, 'pieza', 'otros', 'pending', ?, 't', 't')`,
    [id, LIST, HOUSE, qty, ANA],
  );
  await pendingWrites(b); // esa inserción no se sube: ya existe en el servidor
  return { a, b, id, server };
}

async function arrive(server: ServerModel, order: [PowerSyncDatabase, string][]) {
  for (const [db, actor] of order) {
    for (const w of await pendingWrites(db)) server.apply(w, actor);
  }
}

beforeEach(() => {
  dirs = [];
  dbs = [];
});
afterEach(async () => {
  for (const db of dbs) await db.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe('E1 · dos personas palomean el mismo artículo sin conexión', () => {
  for (const [first, second] of [
    ['A', 'B'],
    ['B', 'A'],
  ] as const) {
    it(`llega primero ${first}: gana su atribución y el estado converge`, async () => {
      const { a, b, id, server } = await setup();
      await setBought(a, id, true, ANA);
      await setBought(b, id, true, BETO);
      const clients: Record<string, [PowerSyncDatabase, string]> = { A: [a, ANA], B: [b, BETO] };
      await arrive(server, [clients[first]!, clients[second]!]);
      const row = server.rows.get(id)!;
      assert.equal(row.status, 'bought');
      assert.equal(row.bought_by, first === 'A' ? ANA : BETO);
    });
  }
});

describe('E2 · uno edita mientras otro borra', () => {
  it('borrado antes que edición: gana el borrado; la edición queda en la fila oculta', async () => {
    const { a, b, id, server } = await setup();
    await softDeleteItem(a, id);
    await updateItem(b, id, { name: 'Leche light', quantity: 6 });
    await arrive(server, [
      [a, ANA],
      [b, BETO],
    ]);
    const row = server.rows.get(id)!;
    assert.notEqual(row.deleted_at, null);
    assert.equal(row.name, 'Leche light');
    assert.equal(row.quantity, 6);
  });

  it('edición antes que borrado: queda borrado (con la edición en la fila)', async () => {
    const { a, b, id, server } = await setup();
    await softDeleteItem(a, id);
    await updateItem(b, id, { name: 'Leche light' });
    await arrive(server, [
      [b, BETO],
      [a, ANA],
    ]);
    const row = server.rows.get(id)!;
    assert.notEqual(row.deleted_at, null);
    assert.equal(row.name, 'Leche light');
  });

  it('palomear un artículo ya borrado no lo resucita', async () => {
    const { a, b, id, server } = await setup();
    await softDeleteItem(a, id);
    await setBought(b, id, true, BETO);
    await arrive(server, [
      [a, ANA],
      [b, BETO],
    ]);
    assert.notEqual(server.rows.get(id)!.deleted_at, null);
  });
});

describe('E2b · deshacer borrado', () => {
  const visible = async (db: PowerSyncDatabase, id: string) =>
    (await db.get<{ deleted_at: string | null }>('SELECT deleted_at FROM items WHERE id = ?', [id]))
      .deleted_at === null;

  it('ya sincronizado: el borrado sube, y después el deshacer lo restaura', async () => {
    const { a, id, server } = await setup();
    await softDeleteItem(a, id);
    await arrive(server, [[a, ANA]]);
    assert.notEqual(server.rows.get(id)!.deleted_at, null);
    await restoreItem(a, id);
    assert.equal(await visible(a, id), true);
    const writes = await pendingWrites(a);
    assert.deepEqual(
      writes.map((w) => w.kind),
      ['restore'],
    );
    for (const w of writes) server.apply(w, ANA);
    assert.equal(server.rows.get(id)!.deleted_at, null);
  });

  it('sin conexión: borrar y deshacer antes de sincronizar deja el artículo visible', async () => {
    const { a, id, server } = await setup();
    await softDeleteItem(a, id);
    await restoreItem(a, id);
    await arrive(server, [[a, ANA]]);
    assert.equal(server.rows.get(id)!.deleted_at, null);
  });

  it('vuelve con lo que otra persona cambió mientras estaba borrado', async () => {
    const { a, b, id, server } = await setup(2);
    await softDeleteItem(a, id);
    await arrive(server, [[a, ANA]]);
    await updateItem(b, id, { note: 'deslactosada' });
    await incrementQuantity(b, id, 1);
    await arrive(server, [[b, BETO]]);
    await restoreItem(a, id);
    await arrive(server, [[a, ANA]]);
    const row = server.rows.get(id)!;
    assert.equal(row.deleted_at, null);
    assert.equal(row.note, 'deslactosada');
    assert.equal(row.quantity, 3);
  });

  it('si otra persona lo borró primero, deshacer no lo restaura', async () => {
    const { a, b, id, server } = await setup();
    await softDeleteItem(b, id);
    await softDeleteItem(a, id);
    await restoreItem(a, id);
    await arrive(server, [
      [b, BETO],
      [a, ANA],
    ]);
    assert.notEqual(server.rows.get(id)!.deleted_at, null);
  });

  it('deshacer sobre un artículo no borrado no genera operación', async () => {
    const { a, id } = await setup();
    await restoreItem(a, id);
    assert.deepEqual(await pendingWrites(a), []);
  });
});

describe('E3 · dos editan la cantidad a la vez', () => {
  for (const [first, second, expected] of [
    ['A', 'B', 5],
    ['B', 'A', 3],
  ] as const) {
    it(`llega primero ${first}: gana el último en llegar (${expected}), no se suman`, async () => {
      const { a, b, id, server } = await setup(2);
      await updateItem(a, id, { quantity: 3 });
      await updateItem(b, id, { quantity: 5 });
      const clients: Record<string, [PowerSyncDatabase, string]> = { A: [a, ANA], B: [b, BETO] };
      await arrive(server, [clients[first]!, clients[second]!]);
      assert.equal(server.rows.get(id)!.quantity, expected);
    });
  }

  it('campos distintos no se pisan: A cambia la nota y B la cantidad', async () => {
    const { a, b, id, server } = await setup(2);
    await updateItem(a, id, { note: 'sin lactosa' });
    await updateItem(b, id, { quantity: 4 });
    await arrive(server, [
      [a, ANA],
      [b, BETO],
    ]);
    const row = server.rows.get(id)!;
    assert.equal(row.note, 'sin lactosa');
    assert.equal(row.quantity, 4);
  });
});

describe('E4 · dos personas suman cantidad sin conexión', () => {
  const localQty = async (db: PowerSyncDatabase, id: string) =>
    (await db.get<{ quantity: number }>('SELECT quantity FROM items WHERE id = ?', [id])).quantity;

  for (const order of ['AB', 'BA'] as const) {
    it(`sobreviven ambas sumas (llegada ${order})`, async () => {
      const { a, b, id, server } = await setup(2);
      await incrementQuantity(a, id, 1);
      await incrementQuantity(b, id, 3);
      // Cada quien ve su propia suma mientras está sin conexión.
      assert.equal(await localQty(a, id), 3);
      assert.equal(await localQty(b, id), 5);
      const clients = { A: [a, ANA], B: [b, BETO] } as const;
      await arrive(
        server,
        order.split('').map((k) => [...clients[k as 'A' | 'B']] as [PowerSyncDatabase, string]),
      );
      assert.equal(server.rows.get(id)!.quantity, 6); // 2 + 1 + 3
    });
  }

  it('la cola lleva la suma como delta, no como valor absoluto', async () => {
    const { a, id } = await setup(2);
    await incrementQuantity(a, id, 1);
    await incrementQuantity(a, id, 1);
    const writes = await pendingWrites(a);
    assert.deepEqual(
      writes.map((w) => w.kind === 'increment' && w.delta),
      [1, 1],
    );
    const opIds = writes.map((w) => (w.kind === 'increment' ? w.opId : ''));
    assert.notEqual(opIds[0], opIds[1]);
  });

  it('la marca no se hereda: editar después de sumar es un UPDATE normal', async () => {
    const { a, id } = await setup(2);
    await incrementQuantity(a, id, 1);
    await updateItem(a, id, { note: 'fría' });
    await updateItem(a, id, { quantity: 8 });
    const writes = await pendingWrites(a);
    assert.deepEqual(
      writes.map((w) => w.kind),
      ['increment', 'update', 'update'],
    );
  });

  it('reintentar la subida no suma dos veces', async () => {
    const { a, id, server } = await setup(2);
    await incrementQuantity(a, id, 1);
    const writes = await pendingWrites(a);
    for (const w of [...writes, ...writes]) server.apply(w, ANA);
    assert.equal(server.rows.get(id)!.quantity, 3);
  });

  it('un artículo creado y sumado sin conexión sube primero el alta y luego la suma', async () => {
    const { a, server } = await setup(2);
    const id = await addItem(a, { listId: LIST, householdId: HOUSE, userId: ANA, name: 'Pan' });
    await incrementQuantity(a, id, 2);
    const writes = await pendingWrites(a);
    assert.deepEqual(
      writes.map((w) => w.kind),
      ['insert', 'increment'],
    );
    server.apply(writes[0]!, ANA);
    server.rows.get(id)!.deleted_at = null;
    server.apply(writes[1]!, ANA);
    assert.equal(server.rows.get(id)!.quantity, 3);
  });
});

describe('subida repetida (reintento tras corte de red)', () => {
  it('aplicar dos veces la misma cola da el mismo estado', async () => {
    const { a, id, server } = await setup();
    await setBought(a, id, true, ANA);
    await updateItem(a, id, { quantity: 3 });
    const batch = await a.getCrudBatch(100);
    const writes = (batch?.crud ?? []).map((c) => planWrite(c)).filter((w) => w !== null);
    for (const w of writes) server.apply(w, ANA);
    const once = JSON.stringify(server.rows.get(id));
    for (const w of writes) server.apply(w, ANA);
    assert.equal(JSON.stringify(server.rows.get(id)), once);
  });
});
