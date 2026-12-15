import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';

import { DEFAULT_PREFS, getPrefs, setPref, type PrefKey } from '../prefsRepo';
import { AppSchema } from '../schema';

const USER = '44444444-4444-4444-8444-444444444444';
let dir: string;
let db: PowerSyncDatabase;

async function crud() {
  const batch = await db.getCrudBatch(100);
  return batch?.crud.map((c) => ({ op: c.op, table: c.table, id: c.id, data: c.opData })) ?? [];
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

describe('prefsRepo', () => {
  it('sin fila todo está activado (igual que decide el servidor)', async () => {
    assert.deepEqual(await getPrefs(db, USER), DEFAULT_PREFS);
  });

  it('la primera preferencia crea la fila con el id de la persona y deja el resto activado', async () => {
    await setPref(db, USER, 'items_added', false);
    assert.deepEqual(await getPrefs(db, USER), {
      items_added: false,
      store_trips: true,
      comments: true,
    });
    const queue = await crud();
    assert.equal(queue.length, 1);
    assert.partialDeepStrictEqual(queue[0], { op: 'PUT', table: 'notification_prefs', id: USER });
  });

  it('cambiar una preferencia sube solo esa columna', async () => {
    await setPref(db, USER, 'items_added', false);
    await (await db.getCrudBatch(100))?.complete();
    await setPref(db, USER, 'store_trips', false);
    const [op] = await crud();
    assert.partialDeepStrictEqual(op, { op: 'PATCH', table: 'notification_prefs', id: USER });
    assert.deepEqual(Object.keys(op!.data ?? {}).sort(), ['store_trips', 'updated_at']);
    assert.deepEqual(await getPrefs(db, USER), {
      items_added: false,
      store_trips: false,
      comments: true,
    });
  });

  it('poner el mismo valor no genera operaciones', async () => {
    await setPref(db, USER, 'comments', true);
    await (await db.getCrudBatch(100))?.complete();
    await setPref(db, USER, 'comments', true);
    assert.equal((await crud()).length, 0);
  });

  it('rechaza una clave que no existe (no se arma SQL con texto libre)', async () => {
    await assert.rejects(setPref(db, USER, 'id; DROP TABLE x' as PrefKey, true));
  });
});
