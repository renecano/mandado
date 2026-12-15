import type { CommonPowerSyncDatabase } from '@powersync/common';

import type { Category, Item, Unit } from '@/features/items/model';

/**
 * Todas las escrituras van a SQLite local; PowerSync las encola y las sube cuando hay red.
 * Solo se actualizan las columnas que cambian: PowerSync sube un PATCH con esas columnas
 * y así dos personas que editan campos distintos no se pisan (ADR 0003).
 */
type Db = Pick<CommonPowerSyncDatabase, 'execute' | 'get' | 'getAll' | 'getOptional'>;

const now = () => new Date().toISOString();

export type NewItem = {
  listId: string;
  householdId: string;
  userId: string;
  name: string;
  quantity?: number;
  unit?: Unit;
  category?: Category;
  note?: string | null;
};

export async function addItem(db: Db, input: NewItem): Promise<string> {
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id');
  const ts = now();
  await db.execute(
    `INSERT INTO items (id, list_id, household_id, name, quantity, unit, category, note,
       status, added_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
    [
      id,
      input.listId,
      input.householdId,
      input.name.trim(),
      input.quantity ?? 1,
      input.unit ?? 'pieza',
      input.category ?? 'otros',
      input.note ?? null,
      input.userId,
      ts,
      ts,
    ],
  );
  return id;
}

export async function setBought(db: Db, itemId: string, bought: boolean, userId: string) {
  const ts = now();
  if (bought) {
    await db.execute(
      `UPDATE items SET status = 'bought', bought_by = ?, bought_at = ?, updated_at = ?
       WHERE id = ? AND status <> 'bought'`,
      [userId, ts, ts, itemId],
    );
  } else {
    await db.execute(
      `UPDATE items SET status = 'pending', bought_by = NULL, bought_at = NULL, updated_at = ?
       WHERE id = ? AND status <> 'pending'`,
      [ts, itemId],
    );
  }
}

export type ItemPatch = Partial<Pick<Item, 'name' | 'quantity' | 'unit' | 'category' | 'note'>>;

const EDITABLE = ['name', 'quantity', 'unit', 'category', 'note'] as const;

/** Actualiza solo los campos que realmente cambian respecto a lo guardado. */
export async function updateItem(db: Db, itemId: string, patch: ItemPatch): Promise<void> {
  const current = await db.getOptional<Item>('SELECT * FROM items WHERE id = ?', [itemId]);
  if (!current) return;
  const sets: string[] = [];
  const params: (string | number | null)[] = [];
  for (const key of EDITABLE) {
    if (!(key in patch)) continue;
    let value = patch[key] ?? null;
    if (key === 'name' && typeof value === 'string') value = value.trim();
    if (value !== current[key]) {
      sets.push(`${key} = ?`);
      params.push(value);
    }
  }
  if (sets.length === 0) return;
  sets.push('updated_at = ?');
  params.push(now(), itemId);
  await db.execute(`UPDATE items SET ${sets.join(', ')} WHERE id = ?`, params);
}

/**
 * Suma a la cantidad. Localmente actualiza el valor; a Postgres sube solo el delta (RPC
 * atómica), así que las sumas de dos personas sin conexión se conservan (ADR 0003).
 */
export async function incrementQuantity(db: Db, itemId: string, delta: number): Promise<void> {
  if (!(delta > 0)) return;
  await db.execute(
    `UPDATE items SET quantity = quantity + ?, updated_at = ?,
       _metadata = json_object('op', 'increment', 'delta', ?, 'opId', uuid())
     WHERE id = ? AND deleted_at IS NULL`,
    [delta, now(), delta, itemId],
  );
}

export async function softDeleteItem(db: Db, itemId: string): Promise<void> {
  const ts = now();
  await db.execute(
    'UPDATE items SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
    [ts, ts, itemId],
  );
}

/** Borra (lógico) todos los comprados de una lista. Devuelve sus ids, para poder deshacer. */
export async function clearBought(db: Db, listId: string): Promise<string[]> {
  const ts = now();
  const res = await db.execute(
    `UPDATE items SET deleted_at = ?, updated_at = ?
     WHERE list_id = ? AND status = 'bought' AND deleted_at IS NULL RETURNING id`,
    [ts, ts, listId],
  );
  return ((res.rows?._array ?? []) as { id: string }[]).map((r) => r.id);
}

/**
 * Deshace un borrado propio, se haya sincronizado o no. No se sube como PATCH: el servidor
 * solo restaura por la RPC `restore_item` (ADR 0003).
 */
export async function restoreItem(db: Db, itemId: string): Promise<void> {
  await db.execute(
    `UPDATE items SET deleted_at = NULL, updated_at = ?, _metadata = json_object('op', 'restore')
     WHERE id = ? AND deleted_at IS NOT NULL`,
    [now(), itemId],
  );
}

export type ItemRow = Item & {
  added_by_name: string | null;
  bought_by_name: string | null;
  comment_count: number;
};

export const ITEMS_QUERY = `
  SELECT i.*, a.display_name AS added_by_name, b.display_name AS bought_by_name,
         (SELECT COUNT(*) FROM item_comments c
          WHERE c.item_id = i.id AND c.deleted_at IS NULL) AS comment_count
  FROM items i
  LEFT JOIN profiles a ON a.id = i.added_by
  LEFT JOIN profiles b ON b.id = i.bought_by
  WHERE i.list_id = ? AND i.deleted_at IS NULL`;

export async function listItems(db: Db, listId: string): Promise<ItemRow[]> {
  return db.getAll<ItemRow>(ITEMS_QUERY, [listId]);
}
