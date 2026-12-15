// Pruebas contra un SQLite real con el SDK de PowerSync (Node). Se ejecutan con `npm run test:data`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';

import { estimateTotal, itemStoreId } from '@/features/stores/model';

import { addItem, setBought, softDeleteItem } from '../itemsRepo';
import { AppSchema } from '../schema';
import {
  ACTIVE_TRIPS_QUERY,
  activeTripsSince,
  addCustomStore,
  DuplicateStoreError,
  endTrip,
  ITEM_STORES_QUERY,
  linkItemStore,
  listItemStores,
  listStores,
  removeCustomStore,
  setItemStorePrice,
  startTrip,
  STORE_PENDING_COUNTS_QUERY,
  STORE_SHOPPING_QUERY,
  unlinkItemStore,
} from '../storesRepo';

const USER = 'u-ana';
const HOUSE = '11111111-1111-4111-8111-111111111111';
const OTHER_HOUSE = '22222222-2222-4222-8222-222222222222';
const LIST = '33333333-3333-4333-8333-333333333333';
const COSTCO = '0c0c0c0c-0000-4000-8000-000000000001';
const OXXO = '0c0c0c0c-0000-4000-8000-000000000002';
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

async function seedCatalog() {
  for (const [id, slug, name, kind] of [
    [COSTCO, 'costco', 'Costco', 'club'],
    [OXXO, 'oxxo', 'Oxxo', 'conveniencia'],
  ] as const) {
    await db.execute(
      `INSERT INTO stores (id, household_id, slug, name, kind, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, '2026-01-01', '2026-01-01')`,
      [id, slug, name, kind],
    );
  }
  await drainQueue();
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mandado-'));
  db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'test.db', dbLocation: dir },
  });
  await db.init();
  await seedCatalog();
});

afterEach(async () => {
  await db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('storesRepo · tiendas', () => {
  it('lista primero el catálogo y luego las tiendas propias del hogar, sin las de otro hogar', async () => {
    await addCustomStore(db, {
      householdId: HOUSE,
      userId: USER,
      name: 'Tianguis',
      kind: 'mercado',
    });
    await addCustomStore(db, {
      householdId: OTHER_HOUSE,
      userId: USER,
      name: 'Ajena',
      kind: 'tienda',
    });
    const names = (await listStores(db, HOUSE)).map((s) => s.name);
    assert.deepEqual(names, ['Costco', 'Oxxo', 'Tianguis']);
  });

  it('crea una tienda propia limpiando espacios y la encola como PUT', async () => {
    const id = await addCustomStore(db, {
      householdId: HOUSE,
      userId: USER,
      name: '  Tienda   de   doña Mary ',
      kind: 'tienda',
    });
    const [store] = (await listStores(db, HOUSE)).filter((s) => s.id === id);
    assert.equal(store?.name, 'Tienda de doña Mary');
    const queue = await crud();
    assert.equal(queue.length, 1);
    assert.partialDeepStrictEqual(queue[0], { op: 'PUT', table: 'stores', id });
  });

  it('rechaza un nombre que ya existe en el catálogo o en el hogar, sin importar acentos ni mayúsculas', async () => {
    await assert.rejects(
      addCustomStore(db, { householdId: HOUSE, userId: USER, name: ' COSTCO ', kind: 'club' }),
      DuplicateStoreError,
    );
    await addCustomStore(db, {
      householdId: HOUSE,
      userId: USER,
      name: 'Mercadó',
      kind: 'mercado',
    });
    await assert.rejects(
      addCustomStore(db, { householdId: HOUSE, userId: USER, name: 'mercado', kind: 'mercado' }),
      DuplicateStoreError,
    );
  });

  it('quitar una tienda propia es borrado lógico y no toca el catálogo', async () => {
    const id = await addCustomStore(db, {
      householdId: HOUSE,
      userId: USER,
      name: 'Tianguis',
      kind: 'mercado',
    });
    await removeCustomStore(db, id);
    await removeCustomStore(db, COSTCO);
    const names = (await listStores(db, HOUSE)).map((s) => s.name);
    assert.deepEqual(names, ['Costco', 'Oxxo']);
  });
});

describe('storesRepo · precios por tienda', () => {
  async function newItem(name = 'Leche') {
    const id = await addItem(db, { ...base, name });
    await drainQueue();
    return id;
  }

  it('liga una tienda con un id determinista y es idempotente', async () => {
    const item = await newItem();
    const id = await linkItemStore(db, { itemId: item, storeId: COSTCO, householdId: HOUSE });
    assert.equal(id, itemStoreId(item, COSTCO));
    await linkItemStore(db, { itemId: item, storeId: COSTCO, householdId: HOUSE });
    const queue = await crud();
    assert.equal(queue.length, 1, 'ligar dos veces no genera una segunda operación');
    assert.partialDeepStrictEqual(queue[0], { op: 'PUT', table: 'item_stores', id });
    assert.equal((await listItemStores(db, item)).length, 1);
  });

  it('un artículo puede tener varias tiendas', async () => {
    const item = await newItem();
    await linkItemStore(db, { itemId: item, storeId: COSTCO, householdId: HOUSE });
    await linkItemStore(db, { itemId: item, storeId: OXXO, householdId: HOUSE });
    assert.deepEqual(
      (await listItemStores(db, item)).map((s) => s.store_name),
      ['Costco', 'Oxxo'],
    );
  });

  it('guarda el último precio con su fecha y un precio nuevo lo reemplaza', async () => {
    const item = await newItem();
    await setItemStorePrice(db, {
      itemId: item,
      storeId: COSTCO,
      householdId: HOUSE,
      price: 38.5,
      date: '2026-12-10',
    });
    const [row] = await listItemStores(db, item);
    assert.partialDeepStrictEqual(row, {
      store_id: COSTCO,
      price: 38.5,
      price_date: '2026-12-10',
    });
    // Un precio nuevo reemplaza al anterior (último precio), no se acumula historial aquí.
    await setItemStorePrice(db, {
      itemId: item,
      storeId: COSTCO,
      householdId: HOUSE,
      price: 41,
      date: '2026-12-15',
    });
    const rows = await listItemStores(db, item);
    assert.equal(rows.length, 1);
    assert.partialDeepStrictEqual(rows[0], { price: 41, price_date: '2026-12-15' });
  });

  it('poner el mismo precio y fecha otra vez no genera operaciones', async () => {
    const item = await newItem();
    const input = {
      itemId: item,
      storeId: COSTCO,
      householdId: HOUSE,
      price: 20,
      date: '2026-12-10',
    };
    await setItemStorePrice(db, input);
    await drainQueue();
    await setItemStorePrice(db, input);
    assert.equal((await crud()).length, 0);
  });

  it('un precio nulo borra precio y fecha juntos (la base exige que vayan en pareja)', async () => {
    const item = await newItem();
    await setItemStorePrice(db, {
      itemId: item,
      storeId: COSTCO,
      householdId: HOUSE,
      price: 20,
      date: '2026-12-10',
    });
    await setItemStorePrice(db, {
      itemId: item,
      storeId: COSTCO,
      householdId: HOUSE,
      price: null,
    });
    assert.partialDeepStrictEqual((await listItemStores(db, item))[0], {
      price: null,
      price_date: null,
    });
  });

  it('quitar una tienda es borrado lógico; al volver a ligarla conserva el último precio', async () => {
    const item = await newItem();
    await setItemStorePrice(db, {
      itemId: item,
      storeId: COSTCO,
      householdId: HOUSE,
      price: 20,
      date: '2026-12-10',
    });
    await unlinkItemStore(db, item, COSTCO);
    assert.equal((await listItemStores(db, item)).length, 0);
    await linkItemStore(db, { itemId: item, storeId: COSTCO, householdId: HOUSE });
    assert.partialDeepStrictEqual((await listItemStores(db, item))[0], { price: 20 });
  });

  it('una tienda propia que se quita deja de aparecer en el artículo', async () => {
    const item = await newItem();
    const store = await addCustomStore(db, {
      householdId: HOUSE,
      userId: USER,
      name: 'Tianguis',
      kind: 'mercado',
    });
    await linkItemStore(db, { itemId: item, storeId: store, householdId: HOUSE });
    await removeCustomStore(db, store);
    assert.equal((await listItemStores(db, item)).length, 0);
  });
});

describe('storesRepo · vista "Voy a [tienda]"', () => {
  async function priced(name: string, store: string, price: number | null, qty = 1) {
    const id = await addItem(db, { ...base, name });
    await db.execute('UPDATE items SET quantity = ? WHERE id = ?', [qty, id]);
    if (price === null) {
      await linkItemStore(db, { itemId: id, storeId: store, householdId: HOUSE });
    } else {
      await setItemStorePrice(db, {
        itemId: id,
        storeId: store,
        householdId: HOUSE,
        price,
        date: '2026-12-10',
      });
    }
    return id;
  }

  it('muestra solo lo pendiente de esa tienda y calcula el total estimado', async () => {
    await priced('Leche', COSTCO, 38.5, 2);
    await priced('Huevo', COSTCO, 80);
    await priced('Pan', COSTCO, null);
    await priced('Refresco', OXXO, 20);
    const rows = await db.getAll<{ name: string; quantity: number; price: number | null }>(
      STORE_SHOPPING_QUERY,
      [COSTCO, HOUSE],
    );
    assert.deepEqual(rows.map((r) => r.name).sort(), ['Huevo', 'Leche', 'Pan']);
    assert.deepEqual(estimateTotal(rows), { total: 157, priced: 2, unpriced: 1 });
  });

  it('no incluye lo comprado, lo borrado ni las tiendas quitadas del artículo', async () => {
    const bought = await priced('Comprado', COSTCO, 10);
    const deleted = await priced('Borrado', COSTCO, 10);
    const unlinked = await priced('Quitada', COSTCO, 10);
    await priced('Vigente', COSTCO, 10);
    await setBought(db, bought, true, USER);
    await softDeleteItem(db, deleted);
    await unlinkItemStore(db, unlinked, COSTCO);
    const rows = await db.getAll<{ name: string }>(STORE_SHOPPING_QUERY, [COSTCO, HOUSE]);
    assert.deepEqual(
      rows.map((r) => r.name),
      ['Vigente'],
    );
  });

  it('cuenta los pendientes por tienda', async () => {
    await priced('Leche', COSTCO, 38.5);
    await priced('Huevo', COSTCO, 80);
    await priced('Refresco', OXXO, 20);
    const counts = await db.getAll<{ store_id: string; pending: number }>(
      STORE_PENDING_COUNTS_QUERY,
      [HOUSE],
    );
    assert.deepEqual(Object.fromEntries(counts.map((c) => [c.store_id, c.pending])), {
      [COSTCO]: 2,
      [OXXO]: 1,
    });
  });

  it('el mismo artículo en dos tiendas aparece en las dos con su propio precio', async () => {
    const id = await priced('Leche', COSTCO, 38.5);
    await setItemStorePrice(db, {
      itemId: id,
      storeId: OXXO,
      householdId: HOUSE,
      price: 29,
      date: '2026-12-11',
    });
    const costco = await db.getAll<{ price: number }>(STORE_SHOPPING_QUERY, [COSTCO, HOUSE]);
    const oxxo = await db.getAll<{ price: number }>(STORE_SHOPPING_QUERY, [OXXO, HOUSE]);
    assert.equal(costco[0]?.price, 38.5);
    assert.equal(oxxo[0]?.price, 29);
    assert.equal((await db.getAll(ITEM_STORES_QUERY, [id])).length, 2);
  });
});

describe('storesRepo · "voy a"', () => {
  it('muestra los viajes recientes sin terminar y oculta los terminados y los viejos', async () => {
    await db.execute(
      `INSERT INTO profiles (id, display_name, avatar_color, created_at, updated_at)
       VALUES ('u-beto', 'Beto', '#C2410C', '2026-01-01', '2026-01-01')`,
    );
    const active = await startTrip(db, { householdId: HOUSE, storeId: COSTCO, userId: 'u-beto' });
    const ended = await startTrip(db, { householdId: HOUSE, storeId: OXXO, userId: 'u-beto' });
    await endTrip(db, ended);
    await db.execute(
      `INSERT INTO store_trips (id, household_id, store_id, user_id, created_at)
       VALUES ('old', ?, ?, 'u-beto', '2020-01-01T00:00:00.000Z')`,
      [HOUSE, OXXO],
    );
    const rows = await db.getAll<{ id: string; store_name: string; display_name: string }>(
      ACTIVE_TRIPS_QUERY,
      [HOUSE, activeTripsSince()],
    );
    assert.deepEqual(
      rows.map((r) => [r.id, r.store_name, r.display_name]),
      [[active, 'Costco', 'Beto']],
    );
  });

  it('terminar un viaje sube solo ended_at', async () => {
    const trip = await startTrip(db, { householdId: HOUSE, storeId: COSTCO, userId: USER });
    await drainQueue();
    await endTrip(db, trip);
    const [op] = await crud();
    assert.partialDeepStrictEqual(op, { op: 'PATCH', table: 'store_trips', id: trip });
    assert.deepEqual(Object.keys(op!.data ?? {}), ['ended_at']);
  });
});
