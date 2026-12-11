import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';

import {
  createList,
  LISTS_QUERY,
  MEMBERS_QUERY,
  softDeleteList,
  updateProfileLocal,
} from '../householdsRepo';
import { AppSchema } from '../schema';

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

describe('householdsRepo (SQLite local real)', () => {
  it('crear y borrar listas offline encola PUT y PATCH', async () => {
    const id = await createList(db, 'h1', '  Depa ');
    assert.deepEqual(
      (await db.getAll<{ name: string }>(LISTS_QUERY, ['h1'])).map((l) => l.name),
      ['Depa'],
    );
    await (await db.getCrudBatch(10))?.complete();
    await softDeleteList(db, id);
    assert.equal((await db.getAll(LISTS_QUERY, ['h1'])).length, 0);
    const [op] = (await db.getCrudBatch(10))!.crud;
    assert.equal(op!.op, 'PATCH');
    assert.deepEqual(Object.keys(op!.opData ?? {}).sort(), ['deleted_at', 'updated_at']);
  });

  it('editar el perfil sube solo lo que cambió', async () => {
    await db.execute(
      "INSERT INTO profiles (id, display_name, avatar_color, created_at, updated_at) VALUES ('u1', 'ana', '#0F766E', 't', 't')",
    );
    await (await db.getCrudBatch(10))?.complete();
    await updateProfileLocal(db, 'u1', { display_name: 'Ana María', avatar_color: '#0F766E' });
    const [op] = (await db.getCrudBatch(10))!.crud;
    assert.deepEqual(Object.keys(op!.opData ?? {}).sort(), ['display_name', 'updated_at']);
  });

  it('la consulta de miembros une con perfiles y ordena por ingreso', async () => {
    await db.execute(
      "INSERT INTO profiles (id, display_name, avatar_color, created_at, updated_at) VALUES ('u1', 'Ana', '#0F766E', 't', 't'), ('u2', 'Beto', '#1D4ED8', 't', 't')",
    );
    await db.execute(
      "INSERT INTO household_members (id, household_id, user_id, role, joined_at) VALUES ('m2', 'h1', 'u2', 'member', '2026-01-02'), ('m1', 'h1', 'u1', 'owner', '2026-01-01')",
    );
    const rows = await db.getAll<{ user_id: string; display_name: string; role: string }>(
      MEMBERS_QUERY,
      ['h1'],
    );
    assert.deepEqual(
      rows.map((r) => [r.user_id, r.display_name, r.role]),
      [
        ['u1', 'Ana', 'owner'],
        ['u2', 'Beto', 'member'],
      ],
    );
  });
});
