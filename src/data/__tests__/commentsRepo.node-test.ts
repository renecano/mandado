import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { PowerSyncDatabase } from '@powersync/node';

import { ACTIVITY_QUERY, type ActivityRow } from '../activityRepo';
import {
  addComment,
  COMMENTS_QUERY,
  type CommentRow,
  deleteComment,
  MAX_COMMENT,
} from '../commentsRepo';
import { addItem, ITEMS_QUERY, type ItemRow } from '../itemsRepo';
import { AppSchema } from '../schema';

const ANA = 'u-ana';
const BETO = 'u-beto';
const HOUSE = '11111111-1111-4111-8111-111111111111';
const LIST = '33333333-3333-4333-8333-333333333333';

let dir: string;
let db: PowerSyncDatabase;
let item: string;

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
  for (const [id, name] of [
    [ANA, 'Ana'],
    [BETO, 'Beto'],
  ]) {
    await db.execute(
      `INSERT INTO profiles (id, display_name, avatar_color, created_at, updated_at)
       VALUES (?, ?, '#C2410C', '2026-01-01', '2026-01-01')`,
      [id, name],
    );
  }
  item = await addItem(db, { listId: LIST, householdId: HOUSE, userId: ANA, name: 'Leche' });
  await (await db.getCrudBatch(100))?.complete();
});

afterEach(async () => {
  await db.close();
  rmSync(dir, { recursive: true, force: true });
});

const input = (userId: string, body: string) => ({
  itemId: item,
  householdId: HOUSE,
  userId,
  body,
});

describe('commentsRepo', () => {
  it('agrega un comentario limpio y lo encola como PUT con solo lo necesario', async () => {
    const id = await addComment(db, input(BETO, '  ¿Compro la de 6?  '));
    assert.ok(id);
    const [row] = await db.getAll<CommentRow>(COMMENTS_QUERY, [item]);
    assert.partialDeepStrictEqual(row, {
      id,
      body: '¿Compro la de 6?',
      author_id: BETO,
      author_name: 'Beto',
    });
    const queue = await crud();
    assert.equal(queue.length, 1);
    assert.partialDeepStrictEqual(queue[0], { op: 'PUT', table: 'item_comments', id });
  });

  it('no guarda comentarios vacíos ni de más de 1000 caracteres', async () => {
    assert.equal(await addComment(db, input(ANA, '   ')), null);
    assert.equal(await addComment(db, input(ANA, 'x'.repeat(MAX_COMMENT + 1))), null);
    assert.notEqual(await addComment(db, input(ANA, 'x'.repeat(MAX_COMMENT))), null);
    assert.equal((await db.getAll(COMMENTS_QUERY, [item])).length, 1);
  });

  it('el hilo sale en orden y sin los borrados', async () => {
    const first = await addComment(db, input(ANA, 'primero'));
    await db.execute("UPDATE item_comments SET created_at = '2026-01-01T00:00:01Z' WHERE id = ?", [
      first,
    ]);
    const second = await addComment(db, input(BETO, 'segundo'));
    await db.execute("UPDATE item_comments SET created_at = '2026-01-01T00:00:02Z' WHERE id = ?", [
      second,
    ]);
    const third = await addComment(db, input(ANA, 'tercero'));
    await db.execute("UPDATE item_comments SET created_at = '2026-01-01T00:00:03Z' WHERE id = ?", [
      third,
    ]);
    await deleteComment(db, second!, BETO);
    const bodies = (await db.getAll<CommentRow>(COMMENTS_QUERY, [item])).map((c) => c.body);
    assert.deepEqual(bodies, ['primero', 'tercero']);
  });

  it('solo se pueden borrar los comentarios propios y el borrado sube solo deleted_at', async () => {
    const id = await addComment(db, input(BETO, 'mío'));
    await (await db.getCrudBatch(100))?.complete();
    await deleteComment(db, id!, ANA);
    assert.equal((await crud()).length, 0, 'otra persona no genera ninguna operación');
    assert.equal((await db.getAll(COMMENTS_QUERY, [item])).length, 1);
    await deleteComment(db, id!, BETO);
    const [op] = await crud();
    assert.partialDeepStrictEqual(op, { op: 'PATCH', table: 'item_comments', id });
    assert.deepEqual(Object.keys(op!.data ?? {}).sort(), ['deleted_at', 'updated_at']);
  });

  it('la lista de artículos trae cuántos comentarios vigentes tiene cada uno', async () => {
    await addComment(db, input(ANA, 'uno'));
    const dos = await addComment(db, input(BETO, 'dos'));
    await addComment(db, input(BETO, 'tres'));
    await deleteComment(db, dos!, BETO);
    const [row] = await db.getAll<ItemRow>(ITEMS_QUERY, [LIST]);
    assert.equal(row?.comment_count, 2);
  });
});

describe('activityRepo', () => {
  it('trae lo más reciente primero, con el nombre de quien lo hizo, y solo del hogar pedido', async () => {
    const rows = [
      ['a1', HOUSE, ANA, 'item_added', 'Leche', '2026-12-15T10:00:00Z'],
      ['a2', HOUSE, BETO, 'item_bought', 'Leche', '2026-12-15T11:00:00Z'],
      ['a3', 'otro-hogar', ANA, 'item_added', 'Secreto', '2026-12-15T12:00:00Z'],
      ['a4', HOUSE, null, 'item_deleted', 'Pan', '2026-12-15T09:00:00Z'],
    ] as const;
    for (const [id, household, actor, kind, name, at] of rows) {
      await db.execute(
        `INSERT INTO activity_log (id, household_id, actor_id, kind, item_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, household, actor, kind, name, at],
      );
    }
    const result = await db.getAll<ActivityRow>(ACTIVITY_QUERY, [HOUSE]);
    assert.deepEqual(
      result.map((r) => [r.id, r.actor_name]),
      [
        ['a2', 'Beto'],
        ['a1', 'Ana'],
        ['a4', null],
      ],
    );
  });
});
