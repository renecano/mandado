/**
 * Integración de la subida: SQLite real (cola de PowerSync) → uploader de la app → PostgREST →
 * Postgres, contra un Supabase **local** (el de `supabase start`, en CI). No usa PowerSync
 * Service ni lee `.env`: solo corre contra localhost con las variables INTEGRATION_*.
 *
 * npm run test:integration
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import {
  addItem,
  incrementQuantity,
  restoreItem,
  softDeleteItem,
  updateItem,
} from '../src/data/itemsRepo';
import { AppSchema } from '../src/data/schema';
import { createUploader, type DroppedWrite } from '../src/data/upload';

const URL_ = process.env.INTEGRATION_SUPABASE_URL ?? '';
const ANON = process.env.INTEGRATION_ANON_KEY ?? '';
const SERVICE = process.env.INTEGRATION_SERVICE_KEY ?? '';

// Esta suite crea y borra usuarios: jamás contra un proyecto en la nube.
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(URL_) || !ANON || !SERVICE) {
  throw new Error(
    'Define INTEGRATION_SUPABASE_URL (localhost), INTEGRATION_ANON_KEY y _SERVICE_KEY',
  );
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, SERVICE, noSession);
const dir = mkdtempSync(join(tmpdir(), 'mandado-it-'));

type Device = {
  id: string;
  sb: SupabaseClient;
  db: PowerSyncDatabase;
  dropped: DroppedWrite[];
  /** Sube la cola pendiente, como hace PowerSync al haber conexión. */
  flush: () => Promise<void>;
};

const userIds: string[] = [];
const devices: Device[] = [];
let householdId = '';
let listId = '';

async function device(label: string): Promise<Device> {
  const email = `it-${label}-${randomBytes(6).toString('hex')}@example.test`;
  const password = randomBytes(18).toString('base64url');
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.ifError(error);
  const id = data.user!.id;
  userIds.push(id);
  const sb = createClient(URL_, ANON, noSession);
  assert.ifError((await sb.auth.signInWithPassword({ email, password })).error);
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: `${label}.db`, dbLocation: dir },
  });
  await db.init();
  const dropped: DroppedWrite[] = [];
  const upload = createUploader(sb, (d) => dropped.push(d));
  const d = { id, sb, db, dropped, flush: () => upload({ database: db } as never) };
  devices.push(d);
  return d;
}

const ITEM_COLUMNS = new Set([
  'id',
  ...AppSchema.tables.find((t) => t.name === 'items')!.columns.map((c) => c.name),
]);

/** Simula la descarga de un artículo que ya existe en el servidor, sin encolar nada. */
async function download(d: Device, itemId: string) {
  const { data, error } = await admin.from('items').select('*').eq('id', itemId).single();
  assert.ifError(error);
  const row = data as Record<string, string | number | null>;
  const cols = Object.keys(row).filter((c) => ITEM_COLUMNS.has(c));
  await d.db.execute(
    `INSERT INTO items (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
    cols.map((c) => row[c] ?? null),
  );
  const batch = await d.db.getCrudBatch(1000);
  await batch?.complete();
}

async function serverItem(itemId: string) {
  const { data, error } = await admin.from('items').select('*').eq('id', itemId).single();
  assert.ifError(error);
  return data as Record<string, unknown>;
}

let ana: Device;
let beto: Device;

before(async () => {
  ana = await device('ana');
  beto = await device('beto');
  const hh = await ana.sb.rpc('create_household', { p_name: 'IT', p_list_name: 'Lista IT' });
  assert.ifError(hh.error);
  householdId = hh.data as string;
  const inv = await ana.sb.rpc('create_invitation', { p_household_id: householdId });
  assert.ifError(inv.error);
  const acc = await beto.sb.rpc('accept_invitation', {
    p_code: (inv.data as { code: string }).code,
  });
  assert.ifError(acc.error);
  const list = await admin.from('lists').select('id').eq('household_id', householdId).single();
  assert.ifError(list.error);
  listId = (list.data as { id: string }).id;
});

after(async () => {
  for (const d of devices) await d.db.close();
  if (householdId) await admin.from('households').delete().eq('id', householdId);
  for (const id of userIds) await admin.auth.admin.deleteUser(id);
  rmSync(dir, { recursive: true, force: true });
});

async function newSharedItem(name: string, quantity: number) {
  const id = await addItem(ana.db, { listId, householdId, userId: ana.id, name, quantity });
  await ana.flush();
  await download(beto, id);
  return id;
}

describe('subida a PostgREST', () => {
  it('alta y edición llegan al servidor con el JWT de cada persona', async () => {
    const id = await newSharedItem('Tortillas', 1);
    await updateItem(beto.db, id, { note: 'de maíz' });
    await beto.flush();
    const row = await serverItem(id);
    assert.equal(row.added_by, ana.id);
    assert.equal(row.note, 'de maíz');
    assert.deepEqual([...ana.dropped, ...beto.dropped], []);
  });

  it('dos personas suman sin conexión: el servidor conserva ambas sumas', async () => {
    const id = await newSharedItem('Leche', 2);
    await incrementQuantity(ana.db, id, 1);
    await incrementQuantity(beto.db, id, 3);
    await beto.flush();
    await ana.flush();
    assert.equal(Number((await serverItem(id)).quantity), 6);
    assert.deepEqual([...ana.dropped, ...beto.dropped], []);
  });

  it('reintentar la misma suma (respuesta perdida) no duplica', async () => {
    const id = await newSharedItem('Huevo', 1);
    await incrementQuantity(ana.db, id, 1);
    const tx = await ana.db.getNextCrudTransaction();
    const meta = JSON.parse(tx!.crud[0]!.metadata!) as { opId: string };
    await ana.flush();
    const again = await ana.sb.rpc('increment_item_quantity', {
      p_item_id: id,
      p_delta: 1,
      p_op_id: meta.opId,
    });
    assert.ifError(again.error);
    assert.equal(Number((await serverItem(id)).quantity), 2);
  });

  it('deshacer un borrado ya sincronizado conserva lo que otra persona editó', async () => {
    const id = await newSharedItem('Pan', 1);
    await softDeleteItem(ana.db, id);
    await ana.flush();
    await updateItem(beto.db, id, { note: 'integral' });
    await beto.flush();
    assert.notEqual((await serverItem(id)).deleted_at, null);
    await restoreItem(ana.db, id);
    await ana.flush();
    const row = await serverItem(id);
    assert.equal(row.deleted_at, null);
    assert.equal(row.note, 'integral');
    assert.deepEqual([...ana.dropped, ...beto.dropped], []);
  });

  it('no se puede deshacer el borrado de otra persona', async () => {
    const id = await newSharedItem('Café', 1);
    await softDeleteItem(beto.db, id);
    await beto.flush();
    const res = await ana.sb.rpc('restore_item', { p_item_id: id });
    assert.ifError(res.error);
    assert.equal(res.data, false);
    assert.notEqual((await serverItem(id)).deleted_at, null);
  });
});

describe('sesión perdida', () => {
  it('con la llave anónima PostgREST responde 401 y el cambio se conserva en la cola', async () => {
    const id = await newSharedItem('Arroz', 1);
    await updateItem(ana.db, id, { note: 'pendiente de subir' });

    // Sin la guarda de sesión: es justo lo que pasaría si venciera a media petición.
    const anon = createClient(URL_, ANON, noSession);
    const dropped: DroppedWrite[] = [];
    const unguarded = createUploader(anon, (d) => dropped.push(d));
    await assert.rejects(unguarded({ database: ana.db } as never));
    assert.deepEqual(dropped, []);
    assert.equal((await ana.db.getUploadQueueStats()).count, 1);
    assert.equal((await serverItem(id)).note, null);

    // La misma persona vuelve a entrar: sube.
    await ana.flush();
    assert.equal((await serverItem(id)).note, 'pendiente de subir');
    assert.equal((await ana.db.getUploadQueueStats()).count, 0);
  });
});

describe('invitaciones', () => {
  it('el owner ve quién entró con el código; un miembro no', async () => {
    const owner = await ana.sb.rpc('list_invitations', { p_household_id: householdId });
    assert.ifError(owner.error);
    const rows = owner.data as { uses: { userId: string; isMember: boolean }[] }[];
    assert.deepEqual(
      rows.flatMap((r) => r.uses.map((u) => [u.userId, u.isMember])),
      [[beto.id, true]],
    );
    const member = await beto.sb.rpc('list_invitations', { p_household_id: householdId });
    assert.ifError(member.error);
    assert.deepEqual(member.data, []);
  });
});
