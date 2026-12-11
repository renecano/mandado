// Simula dos clientes SQLite reales (A = Ana, B = Beto) que operan sin conexión y luego
// suben su cola en distinto orden de llegada. Ver docs/adr/0003-conflictos.md.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';

import { addItem, setBought, softDeleteItem, updateItem } from '../itemsRepo';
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
  it('borrado antes que edición: gana el borrado y la edición se descarta', async () => {
    const { a, b, id, server } = await setup();
    await softDeleteItem(a, id);
    await updateItem(b, id, { name: 'Leche light', quantity: 6 });
    await arrive(server, [
      [a, ANA],
      [b, BETO],
    ]);
    const row = server.rows.get(id)!;
    assert.notEqual(row.deleted_at, null);
    assert.equal(row.name, 'Leche');
    assert.equal(row.quantity, 2);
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

  it('palomear un artículo ya borrado no lo cambia', async () => {
    const { a, b, id, server } = await setup();
    await softDeleteItem(a, id);
    await setBought(b, id, true, BETO);
    await arrive(server, [
      [a, ANA],
      [b, BETO],
    ]);
    assert.equal(server.rows.get(id)!.status, 'pending');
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
