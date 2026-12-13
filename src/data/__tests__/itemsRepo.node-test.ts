// Pruebas contra un SQLite real con el SDK de PowerSync (Node). Se ejecutan con `npm run test:data`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';

import {
  addItem,
  clearBought,
  listItems,
  restoreItem,
  setBought,
  softDeleteItem,
  updateItem,
} from '../itemsRepo';
import { AppSchema } from '../schema';

const USER = 'u-ana';
const LIST = 'list-1';
const HOUSE = 'house-1';
const base = { listId: LIST, householdId: HOUSE, userId: USER };

let dir: string;
let db: PowerSyncDatabase;

async function crud() {
  const batch = await db.getCrudBatch(100);
  return batch?.crud.map((c) => ({ op: c.op, table: c.table, id: c.id, data: c.opData })) ?? [];
}

async function drainQueue() {
  await (await db.getCrudBatch(100))?.complete();
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mandado-'));
  db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'test.db', dbLocation: dir },
  });
  await db.init();
});

afterEach(async () => {
  await db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('itemsRepo (SQLite local real)', () => {
  it('agrega un artículo con valores por defecto y lo encola como PUT', async () => {
    const id = await addItem(db, { ...base, name: '  Leche ' });
    const [item] = await listItems(db, LIST);
    assert.partialDeepStrictEqual(item, {
      id,
      name: 'Leche',
      quantity: 1,
      unit: 'pieza',
      category: 'otros',
      status: 'pending',
      added_by: USER,
      bought_by: null,
      deleted_at: null,
    });
    const queue = await crud();
    assert.equal(queue.length, 1);
    assert.partialDeepStrictEqual(queue[0], { op: 'PUT', table: 'items', id });
  });

  it('palomear sube solo status, bought_by, bought_at y updated_at', async () => {
    const id = await addItem(db, { ...base, name: 'Leche' });
    await drainQueue();
    await setBought(db, id, true, USER);
    const [op] = await crud();
    assert.partialDeepStrictEqual(op, { op: 'PATCH', id });
    assert.deepEqual(Object.keys(op!.data ?? {}).sort(), [
      'bought_at',
      'bought_by',
      'status',
      'updated_at',
    ]);
    assert.partialDeepStrictEqual((await listItems(db, LIST))[0], {
      status: 'bought',
      bought_by: USER,
    });
  });

  it('palomear dos veces no genera una segunda operación ni cambia la atribución', async () => {
    const id = await addItem(db, { ...base, name: 'Leche' });
    await drainQueue();
    await setBought(db, id, true, USER);
    await setBought(db, id, true, 'u-beto');
    assert.equal((await crud()).length, 1);
    assert.equal((await listItems(db, LIST))[0]?.bought_by, USER);
  });

  it('despalomear limpia quién y cuándo', async () => {
    const id = await addItem(db, { ...base, name: 'Leche' });
    await setBought(db, id, true, USER);
    await setBought(db, id, false, USER);
    assert.partialDeepStrictEqual((await listItems(db, LIST))[0], {
      status: 'pending',
      bought_by: null,
      bought_at: null,
    });
  });

  it('editar la cantidad sube solo la cantidad (edición por campo)', async () => {
    const id = await addItem(db, { ...base, name: 'Leche' });
    await drainQueue();
    await updateItem(db, id, { quantity: 3, name: 'Leche' });
    const [op] = await crud();
    assert.partialDeepStrictEqual(op, { op: 'PATCH', id });
    assert.deepEqual(Object.keys(op!.data ?? {}).sort(), ['quantity', 'updated_at']);
  });

  it('actualizar sin cambios reales no genera operación', async () => {
    const id = await addItem(db, { ...base, name: 'Leche', quantity: 2 });
    await drainQueue();
    await updateItem(db, id, { quantity: 2, name: ' Leche ', note: null });
    assert.equal((await crud()).length, 0);
  });

  it('borrado lógico: desaparece de la lista pero la fila sigue', async () => {
    const id = await addItem(db, { ...base, name: 'Leche' });
    await softDeleteItem(db, id);
    assert.equal((await listItems(db, LIST)).length, 0);
    const row = await db.get<{ deleted_at: string | null }>(
      'SELECT deleted_at FROM items WHERE id = ?',
      [id],
    );
    assert.notEqual(row.deleted_at, null);
  });

  it('limpiar comprados borra solo los comprados de esa lista', async () => {
    const a = await addItem(db, { ...base, name: 'A' });
    await addItem(db, { ...base, name: 'B' });
    const c = await addItem(db, { ...base, listId: 'otra', name: 'C' });
    await setBought(db, a, true, USER);
    await setBought(db, c, true, USER);
    const cleared = await clearBought(db, LIST);
    assert.deepEqual(cleared, [a]);
    assert.deepEqual(
      (await listItems(db, LIST)).map((i) => i.name),
      ['B'],
    );
    assert.equal((await listItems(db, 'otra')).length, 1);

    // Deshacer devuelve el comprado, todavía marcado como comprado.
    for (const id of cleared) await restoreItem(db, id);
    const back = (await listItems(db, LIST)).find((i) => i.id === a);
    assert.equal(back?.status, 'bought');
  });
});
