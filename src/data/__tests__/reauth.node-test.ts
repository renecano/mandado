/**
 * Cola con SQLite real: sin sesión no se sube ni se pierde nada; al volver a entrar la misma
 * persona, todo sube en orden.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';
import type { SupabaseClient } from '@supabase/supabase-js';

import { addItem, incrementQuantity, softDeleteItem } from '../itemsRepo';
import { AppSchema } from '../schema';
import { createUploader, type DroppedWrite } from '../upload';

let dir = '';
let db: PowerSyncDatabase;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mandado-'));
  db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'c.db', dbLocation: dir },
  });
  await db.init();
});
afterEach(async () => {
  await db.close();
  rmSync(dir, { recursive: true, force: true });
});

/** Cliente falso que anota lo que le llega y responde como diga `reply`. */
function fakeClient(reply: () => { error: unknown; status: number }) {
  const sent: string[] = [];
  const answer = (what: string) => {
    sent.push(what);
    return Promise.resolve(reply());
  };
  const client = {
    from: (table: string) => ({
      upsert: () => answer(`insert ${table}`),
      update: () => ({ eq: () => answer(`update ${table}`) }),
    }),
    rpc: (fn: string) => answer(fn),
  } as unknown as SupabaseClient;
  return { client, sent };
}

const ok = () => ({ error: null, status: 201 });
const count = async () => (await db.getUploadQueueStats()).count;

async function offlineWork() {
  const id = await addItem(db, { listId: 'l', householdId: 'h', userId: 'u', name: 'Leche' });
  await incrementQuantity(db, id, 2);
  await softDeleteItem(db, id);
}

it('sin sesión la cola no se envía y queda intacta; al reautenticar sube todo', async () => {
  await offlineWork();
  let signedIn = false;
  const dropped: DroppedWrite[] = [];
  const { client, sent } = fakeClient(ok);
  const upload = createUploader(
    client,
    (d) => dropped.push(d),
    async () => signedIn,
  );
  const run = () => upload({ database: db } as never);

  await assert.rejects(run(), /Sin sesión/);
  assert.deepEqual(sent, []);
  assert.equal(await count(), 3);

  signedIn = true;
  await run();
  assert.deepEqual(sent, ['insert items', 'increment_item_quantity', 'update items']);
  assert.equal(await count(), 0);
  assert.deepEqual(dropped, []);
});

it('si la sesión vence a media petición, el rechazo por permisos no descarta el cambio', async () => {
  await offlineWork();
  let checks = 0;
  const dropped: DroppedWrite[] = [];
  // Sesión presente antes de enviar, ausente al comprobar el rechazo.
  const { client } = fakeClient(() => ({
    error: { code: '42501', message: 'permission denied' },
    status: 403,
  }));
  const upload = createUploader(
    client,
    (d) => dropped.push(d),
    async () => ++checks === 1,
  );
  await assert.rejects(upload({ database: db } as never), /Sin sesión/);
  assert.equal(await count(), 3);
  assert.deepEqual(dropped, []);
});

it('una petición anónima (401) se reintenta, nunca se descarta', async () => {
  await offlineWork();
  const dropped: DroppedWrite[] = [];
  const { client } = fakeClient(() => ({
    error: { code: '42501', message: 'permission denied for table items' },
    status: 401,
  }));
  const upload = createUploader(client, (d) => dropped.push(d));
  await assert.rejects(upload({ database: db } as never), /permission denied/);
  assert.equal(await count(), 3);
  assert.deepEqual(dropped, []);
});
