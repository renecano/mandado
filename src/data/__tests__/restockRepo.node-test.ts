// Pruebas contra un SQLite real con el SDK de PowerSync (Node). Se ejecutan con `npm run test:data`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';

import {
  MEMBERSHIPS_QUERY,
  type MembershipRow,
  planDeletion,
} from '../../features/account/deletion';
import {
  DISMISSALS_QUERY,
  type DismissalRow,
  dismissSuggestion,
  ITEM_CATEGORIES_QUERY,
  PENDING_NAMES_QUERY,
  PURCHASE_DAYS_QUERY,
  type PurchaseDayRow,
} from '../restockRepo';
import { AppSchema } from '../schema';

const HOUSE = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const LIST = '33333333-3333-4333-8333-333333333333';

let dir: string;
let db: PowerSyncDatabase;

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

describe('dismissSuggestion', () => {
  it('guarda el descarte con el día local y lo encola para subir solo con hogar y nombre', async () => {
    await dismissSuggestion(db, {
      householdId: HOUSE,
      userId: 'u1',
      itemKey: 'leche',
      itemName: 'Leche',
      day: '2026-12-18',
    });
    const rows = await db.getAll<DismissalRow>(DISMISSALS_QUERY, [HOUSE]);
    assert.deepEqual(rows, [{ item_key: 'leche', dismissed_on: '2026-12-18' }]);
    assert.deepEqual(await db.getAll<DismissalRow>(DISMISSALS_QUERY, [OTHER]), []);
    const batch = await db.getCrudBatch(10);
    assert.equal(batch?.crud.length, 1);
    assert.equal(batch?.crud[0]?.table, 'restock_dismissals');
    assert.equal(batch?.crud[0]?.op, 'PUT');
  });
});

describe('consultas de recompra', () => {
  it('compras, categorías y pendientes salen por hogar', async () => {
    await db.execute(
      `INSERT INTO purchases (id, household_id, item_key, item_name, purchased_on, store_id, unit_price, source, created_at)
       VALUES ('p1', ?, 'leche', 'Leche', '2026-12-01', NULL, 27.5, 'manual', '2026-12-01'),
              ('p2', ?, 'pan', 'Pan', '2026-12-02', NULL, NULL, 'manual', '2026-12-02')`,
      [HOUSE, OTHER],
    );
    const days = await db.getAll<PurchaseDayRow>(PURCHASE_DAYS_QUERY, [HOUSE]);
    assert.equal(days.length, 1);
    assert.equal(days[0]?.item_key, 'leche');
    assert.equal(days[0]?.unit_price, 27.5);

    await db.execute(
      `INSERT INTO items (id, list_id, household_id, name, category, status, added_by, created_at, updated_at)
       VALUES ('i1', ?, ?, 'Leche', 'lacteos_huevo', 'pending', 'u1', '2026-12-01', '2026-12-01'),
              ('i2', ?, ?, 'Huevo', 'lacteos_huevo', 'bought', 'u1', '2026-12-01', '2026-12-01')`,
      [LIST, HOUSE, LIST, HOUSE],
    );
    assert.equal((await db.getAll(ITEM_CATEGORIES_QUERY, [HOUSE])).length, 2);
    assert.deepEqual(await db.getAll(PENDING_NAMES_QUERY, [HOUSE]), [{ name: 'Leche' }]);
  });
});

describe('MEMBERSHIPS_QUERY (borrar cuenta)', () => {
  it('cuenta las personas de cada hogar de quien borra', async () => {
    await db.execute(
      `INSERT INTO households (id, name, created_by, created_at, updated_at)
       VALUES (?, 'Casa', 'u1', '2026-01-01', '2026-01-01'), (?, 'Solo yo', 'u1', '2026-01-01', '2026-01-01')`,
      [HOUSE, OTHER],
    );
    await db.execute(
      `INSERT INTO household_members (id, household_id, user_id, role, joined_at)
       VALUES ('m1', ?, 'u1', 'owner', '2026-01-01'), ('m2', ?, 'u2', 'member', '2026-01-02'),
              ('m3', ?, 'u1', 'owner', '2026-01-01')`,
      [HOUSE, HOUSE, OTHER],
    );
    const rows = await db.getAll<MembershipRow>(MEMBERSHIPS_QUERY, ['u1']);
    assert.deepEqual(planDeletion(rows), { erased: ['Solo yo'], kept: ['Casa'] });
  });
});
