// Pruebas contra un SQLite real con el SDK de PowerSync (Node). Se ejecutan con `npm run test:data`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';

import { addItem } from '../itemsRepo';
import {
  deleteReceipt,
  PENDING_ITEMS_QUERY,
  type PendingRow,
  RECEIPT_LINES_QUERY,
  type ReceiptLineRow,
  type ReceiptRow,
  RECEIPTS_QUERY,
  saveReceipt,
} from '../receiptsRepo';
import { AppSchema } from '../schema';
import { setItemStorePrice } from '../storesRepo';

const USER = 'u-ana';
const HOUSE = '11111111-1111-4111-8111-111111111111';
const LIST = '33333333-3333-4333-8333-333333333333';
const COSTCO = '0c0c0c0c-0000-4000-8000-000000000001';
const base = { listId: LIST, householdId: HOUSE, userId: USER };

let dir: string;
let db: PowerSyncDatabase;

async function crud() {
  const batch = await db.getCrudBatch(200);
  return batch?.crud.map((c) => ({ op: c.op, table: c.table, id: c.id, data: c.opData })) ?? [];
}
const drain = async () => void (await (await db.getCrudBatch(200))?.complete());

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mandado-'));
  db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'test.db', dbLocation: dir },
  });
  await db.init();
  await db.execute(
    `INSERT INTO stores (id, household_id, slug, name, kind, created_at, updated_at)
     VALUES (?, NULL, 'costco', 'Costco', 'club', '2026-01-01', '2026-01-01')`,
    [COSTCO],
  );
  await db.execute(
    `INSERT INTO profiles (id, display_name, avatar_color, created_at, updated_at)
     VALUES (?, 'Ana', '#C2410C', '2026-01-01', '2026-01-01')`,
    [USER],
  );
});

afterEach(async () => {
  await db.close();
  rmSync(dir, { recursive: true, force: true });
});

const input = (over: Partial<Parameters<typeof saveReceipt>[1]> = {}) => ({
  householdId: HOUSE,
  userId: USER,
  storeId: COSTCO,
  storeText: null,
  purchasedOn: '2026-12-14',
  total: 79.5,
  lines: [],
  ...over,
});

describe('saveReceipt', () => {
  it('guarda el ticket y sus renglones; marca lo emparejado y deja el precio por tienda', async () => {
    const leche = await addItem(db, { ...base, name: 'Leche' });
    const huevo = await addItem(db, { ...base, name: 'Huevo' });
    await drain();

    const id = await saveReceipt(
      db,
      input({
        lines: [
          {
            raw: 'LECHE LALA 1L 27.50',
            description: 'Leche Lala 1L',
            quantity: 1,
            unitPrice: null,
            total: 27.5,
            itemId: leche,
          },
          {
            raw: '2 BOLSAS 52.00',
            description: 'Bolsas',
            quantity: 2,
            unitPrice: 26,
            total: 52,
            itemId: null,
          },
        ],
      }),
    );

    const [receipt] = await db.getAll<ReceiptRow>(RECEIPTS_QUERY, [HOUSE]);
    assert.partialDeepStrictEqual(receipt, {
      id,
      purchased_on: '2026-12-14',
      total: 79.5,
      store_name: 'Costco',
      line_count: 2,
      created_by_name: 'Ana',
    });

    const lines = await db.getAll<ReceiptLineRow>(RECEIPT_LINES_QUERY, [id]);
    assert.deepEqual(
      lines.map((l) => [l.description, l.line_total, l.matched_item_name]),
      [
        ['Leche Lala 1L', 27.5, 'Leche'],
        ['Bolsas', 52, null],
      ],
    );

    const pending = await db.getAll<PendingRow>(PENDING_ITEMS_QUERY, [HOUSE]);
    assert.deepEqual(
      pending.map((p) => p.id),
      [huevo],
      'lo emparejado ya no está pendiente',
    );

    const price = await db.get<{ price: number; price_date: string }>(
      'SELECT price, price_date FROM item_stores WHERE item_id = ? AND store_id = ?',
      [leche, COSTCO],
    );
    assert.deepEqual({ ...price }, { price: 27.5, price_date: '2026-12-14' });
  });

  it('todo sube en orden: primero el ticket, luego renglones, luego lo demás', async () => {
    const leche = await addItem(db, { ...base, name: 'Leche' });
    await drain();
    await saveReceipt(
      db,
      input({
        lines: [
          {
            raw: null,
            description: 'Leche',
            quantity: 1,
            unitPrice: null,
            total: 27.5,
            itemId: leche,
          },
        ],
      }),
    );
    const queue = await crud();
    const tables = queue.map((q) => q.table);
    assert.equal(tables[0], 'receipts');
    assert.ok(tables.indexOf('receipt_lines') > tables.indexOf('receipts'));
    assert.ok(tables.includes('items') && tables.includes('item_stores'));
    assert.equal(queue[0]?.op, 'PUT');
  });

  it('el precio unitario se calcula si el ticket no lo trae', async () => {
    const leche = await addItem(db, { ...base, name: 'Leche' });
    await saveReceipt(
      db,
      input({
        lines: [
          {
            raw: null,
            description: 'Leche',
            quantity: 3,
            unitPrice: null,
            total: 75,
            itemId: leche,
          },
        ],
      }),
    );
    const row = await db.get<{ price: number }>('SELECT price FROM item_stores WHERE item_id = ?', [
      leche,
    ]);
    assert.equal(row.price, 25);
  });

  it('un ticket más viejo no pisa un precio más reciente', async () => {
    const leche = await addItem(db, { ...base, name: 'Leche' });
    await setItemStorePrice(db, {
      itemId: leche,
      storeId: COSTCO,
      householdId: HOUSE,
      price: 30,
      date: '2026-12-20',
    });
    await saveReceipt(
      db,
      input({
        purchasedOn: '2026-12-14',
        lines: [
          {
            raw: null,
            description: 'Leche',
            quantity: 1,
            unitPrice: null,
            total: 27.5,
            itemId: leche,
          },
        ],
      }),
    );
    const row = await db.get<{ price: number; price_date: string }>(
      'SELECT price, price_date FROM item_stores WHERE item_id = ?',
      [leche],
    );
    assert.deepEqual({ ...row }, { price: 30, price_date: '2026-12-20' });
  });

  it('un ticket más nuevo sí actualiza el precio', async () => {
    const leche = await addItem(db, { ...base, name: 'Leche' });
    await setItemStorePrice(db, {
      itemId: leche,
      storeId: COSTCO,
      householdId: HOUSE,
      price: 20,
      date: '2026-12-01',
    });
    await saveReceipt(
      db,
      input({
        lines: [
          {
            raw: null,
            description: 'Leche',
            quantity: 1,
            unitPrice: null,
            total: 27.5,
            itemId: leche,
          },
        ],
      }),
    );
    const row = await db.get<{ price: number }>('SELECT price FROM item_stores WHERE item_id = ?', [
      leche,
    ]);
    assert.equal(row.price, 27.5);
  });

  it('sin tienda no guarda precios, y conserva el nombre leído', async () => {
    const leche = await addItem(db, { ...base, name: 'Leche' });
    const id = await saveReceipt(
      db,
      input({
        storeId: null,
        storeText: 'Abarrotes Doña Mary',
        lines: [
          {
            raw: null,
            description: 'Leche',
            quantity: 1,
            unitPrice: null,
            total: 27.5,
            itemId: leche,
          },
        ],
      }),
    );
    const [receipt] = await db.getAll<ReceiptRow>(RECEIPTS_QUERY, [HOUSE]);
    assert.equal(receipt?.store_name, 'Abarrotes Doña Mary');
    assert.equal(receipt?.id, id);
    assert.equal((await db.getAll('SELECT 1 FROM item_stores')).length, 0);
  });

  it('con tienda del catálogo no guarda el texto leído', async () => {
    await saveReceipt(db, input({ storeText: 'COSTCO WHOLESALE' }));
    const row = await db.get<{ store_text: string | null }>('SELECT store_text FROM receipts');
    assert.equal(row.store_text, null);
  });

  it('la transacción es atómica: si un renglón falla no queda nada a medias', async () => {
    const leche = await addItem(db, { ...base, name: 'Leche' });
    await drain();
    const broken = { description: undefined } as never; // truena al limpiar el texto
    await assert.rejects(
      saveReceipt(
        db,
        input({
          lines: [
            {
              raw: null,
              description: 'Leche',
              quantity: 1,
              unitPrice: null,
              total: 27.5,
              itemId: leche,
            },
            broken,
          ],
        }),
      ),
    );
    for (const table of ['receipts', 'receipt_lines', 'item_stores']) {
      const row = await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`);
      assert.equal(row.n, 0, `${table} debe quedar vacía`);
    }
    const item = await db.get<{ status: string }>('SELECT status FROM items WHERE id = ?', [leche]);
    assert.equal(item.status, 'pending', 'el artículo no se marcó comprado');
    assert.equal((await crud()).length, 0, 'y no se encoló nada para subir');
  });

  it('un artículo que ya estaba comprado no se vuelve a marcar', async () => {
    const leche = await addItem(db, { ...base, name: 'Leche' });
    await db.execute("UPDATE items SET status = 'bought', bought_by = 'otro' WHERE id = ?", [
      leche,
    ]);
    await drain();
    await saveReceipt(
      db,
      input({
        storeId: null,
        lines: [
          {
            raw: null,
            description: 'Leche',
            quantity: 1,
            unitPrice: null,
            total: 27.5,
            itemId: leche,
          },
        ],
      }),
    );
    const row = await db.get<{ bought_by: string }>('SELECT bought_by FROM items WHERE id = ?', [
      leche,
    ]);
    assert.equal(row.bought_by, 'otro');
  });
});

describe('deleteReceipt', () => {
  it('borrado lógico: desaparece de la lista y sube solo deleted_at', async () => {
    const id = await saveReceipt(db, input());
    await drain();
    await deleteReceipt(db, id);
    assert.equal((await db.getAll(RECEIPTS_QUERY, [HOUSE])).length, 0);
    const [op] = await crud();
    assert.partialDeepStrictEqual(op, { op: 'PATCH', table: 'receipts', id });
    assert.deepEqual(Object.keys(op!.data ?? {}).sort(), ['deleted_at', 'updated_at']);
  });
});

describe('lista de tickets', () => {
  it('lo más reciente primero y solo del hogar pedido', async () => {
    await saveReceipt(db, input({ purchasedOn: '2026-12-01' }));
    await saveReceipt(db, input({ purchasedOn: '2026-12-10' }));
    await saveReceipt(db, input({ householdId: 'otro', purchasedOn: '2026-12-12' }));
    const rows = await db.getAll<ReceiptRow>(RECEIPTS_QUERY, [HOUSE]);
    assert.deepEqual(
      rows.map((r) => r.purchased_on),
      ['2026-12-10', '2026-12-01'],
    );
  });
});
