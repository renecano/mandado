import type { CommonPowerSyncDatabase } from '@powersync/common';

import {
  findStoreByName,
  itemStoreId,
  localDate,
  type ItemStore,
  type Store,
  type StoreKind,
} from '@/features/stores/model';

/**
 * Tiendas, precios por tienda y avisos "voy a". Como el resto de repositorios, escribe en el
 * SQLite local y PowerSync lo sube cuando hay red. El borrado es lógico (`deleted_at`).
 */
type Db = Pick<CommonPowerSyncDatabase, 'execute' | 'get' | 'getAll' | 'getOptional'>;

const now = () => new Date().toISOString();

/** Catálogo común primero (en orden de nombre) y luego las tiendas propias del hogar. */
export const STORES_QUERY = `
  SELECT id, household_id, slug, name, kind, deleted_at FROM stores
  WHERE deleted_at IS NULL AND (household_id IS NULL OR household_id = ?)
  ORDER BY household_id IS NOT NULL, name`;

export async function listStores(db: Db, householdId: string): Promise<Store[]> {
  return db.getAll<Store>(STORES_QUERY, [householdId]);
}

export class DuplicateStoreError extends Error {
  constructor(readonly existing: Store) {
    super(`Ya existe la tienda ${existing.name}`);
  }
}

export async function addCustomStore(
  db: Db,
  input: { householdId: string; userId: string; name: string; kind: StoreKind },
): Promise<string> {
  const name = input.name.trim().replace(/\s+/g, ' ');
  const existing = findStoreByName(await listStores(db, input.householdId), name);
  if (existing) throw new DuplicateStoreError(existing);
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id');
  const ts = now();
  await db.execute(
    `INSERT INTO stores (id, household_id, slug, name, kind, created_by, created_at, updated_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`,
    [id, input.householdId, name, input.kind, input.userId, ts, ts],
  );
  return id;
}

/** Solo las tiendas propias se pueden quitar; el catálogo común no (RLS). */
export async function removeCustomStore(db: Db, storeId: string): Promise<void> {
  const ts = now();
  await db.execute(
    `UPDATE stores SET deleted_at = ?, updated_at = ?
     WHERE id = ? AND household_id IS NOT NULL AND deleted_at IS NULL`,
    [ts, ts, storeId],
  );
}

// ---------------------------------------------------------------- artículo ↔ tienda ↔ precio

export type ItemStoreRow = ItemStore & { store_name: string; store_kind: StoreKind };

/** Tiendas ligadas a un artículo, con su último precio. */
export const ITEM_STORES_QUERY = `
  SELECT x.id, x.item_id, x.store_id, x.household_id, x.price, x.price_date, x.deleted_at,
         s.name AS store_name, s.kind AS store_kind
  FROM item_stores x JOIN stores s ON s.id = x.store_id
  WHERE x.item_id = ? AND x.deleted_at IS NULL AND s.deleted_at IS NULL
  ORDER BY s.household_id IS NOT NULL, s.name`;

export async function listItemStores(db: Db, itemId: string): Promise<ItemStoreRow[]> {
  return db.getAll<ItemStoreRow>(ITEM_STORES_QUERY, [itemId]);
}

/** Liga el artículo a la tienda. Si ya estuvo ligado y se quitó, vuelve con su último precio. */
export async function linkItemStore(
  db: Db,
  input: { itemId: string; storeId: string; householdId: string },
): Promise<string> {
  const id = itemStoreId(input.itemId, input.storeId);
  const ts = now();
  const existing = await db.getOptional<{ deleted_at: string | null }>(
    'SELECT deleted_at FROM item_stores WHERE id = ?',
    [id],
  );
  if (!existing) {
    await db.execute(
      `INSERT INTO item_stores (id, item_id, store_id, household_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, input.itemId, input.storeId, input.householdId, ts, ts],
    );
  } else if (existing.deleted_at !== null) {
    await db.execute('UPDATE item_stores SET deleted_at = NULL, updated_at = ? WHERE id = ?', [
      ts,
      id,
    ]);
  }
  return id;
}

export async function unlinkItemStore(db: Db, itemId: string, storeId: string): Promise<void> {
  const ts = now();
  await db.execute(
    'UPDATE item_stores SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
    [ts, ts, itemStoreId(itemId, storeId)],
  );
}

/**
 * Guarda el último precio de una tienda (liga el artículo si hace falta). `price = null` borra
 * el precio. La fecha es el día local en que se vio.
 */
export async function setItemStorePrice(
  db: Db,
  input: {
    itemId: string;
    storeId: string;
    householdId: string;
    price: number | null;
    date?: string;
  },
): Promise<void> {
  const id = await linkItemStore(db, input);
  const date = input.price === null ? null : (input.date ?? localDate());
  await db.execute(
    `UPDATE item_stores SET price = ?, price_date = ?, updated_at = ?
     WHERE id = ? AND (price IS NOT ? OR price_date IS NOT ?)`,
    [input.price, date, now(), id, input.price, date],
  );
}

// ---------------------------------------------------------------- vista "Voy a [tienda]"

export type StoreShoppingRow = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  category: string;
  note: string | null;
  price: number | null;
  price_date: string | null;
};

/** Lo pendiente del hogar que se consigue en esa tienda, con su último precio. */
export const STORE_SHOPPING_QUERY = `
  SELECT i.id, i.name, i.quantity, i.unit, i.category, i.note, x.price, x.price_date
  FROM item_stores x JOIN items i ON i.id = x.item_id
  WHERE x.store_id = ? AND x.household_id = ? AND x.deleted_at IS NULL
    AND i.deleted_at IS NULL AND i.status = 'pending'
  ORDER BY i.category, i.name`;

/** Cuántos pendientes tiene cada tienda (para elegir a cuál ir). */
export const STORE_PENDING_COUNTS_QUERY = `
  SELECT x.store_id AS store_id, COUNT(*) AS pending
  FROM item_stores x JOIN items i ON i.id = x.item_id
  WHERE x.household_id = ? AND x.deleted_at IS NULL
    AND i.deleted_at IS NULL AND i.status = 'pending'
  GROUP BY x.store_id`;

// ---------------------------------------------------------------- "voy a"

/** Cuánto dura un aviso de "voy a" en pantalla si nadie lo termina. */
export const TRIP_ACTIVE_HOURS = 4;

export async function startTrip(
  db: Db,
  input: { householdId: string; storeId: string; userId: string },
): Promise<string> {
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id');
  await db.execute(
    `INSERT INTO store_trips (id, household_id, store_id, user_id, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [id, input.householdId, input.storeId, input.userId, now()],
  );
  return id;
}

export async function endTrip(db: Db, tripId: string): Promise<void> {
  await db.execute('UPDATE store_trips SET ended_at = ? WHERE id = ? AND ended_at IS NULL', [
    now(),
    tripId,
  ]);
}

export type ActiveTrip = {
  id: string;
  user_id: string;
  store_id: string;
  store_name: string;
  display_name: string | null;
};

/** Quién está en una tienda ahora (avisos de hace menos de `TRIP_ACTIVE_HOURS` y sin terminar). */
export const ACTIVE_TRIPS_QUERY = `
  SELECT t.id, t.user_id, t.store_id, s.name AS store_name, p.display_name
  FROM store_trips t
  JOIN stores s ON s.id = t.store_id
  LEFT JOIN profiles p ON p.id = t.user_id
  WHERE t.household_id = ? AND t.ended_at IS NULL AND t.created_at > ?
  ORDER BY t.created_at DESC`;

export function activeTripsSince(from: Date = new Date()): string {
  return new Date(from.getTime() - TRIP_ACTIVE_HOURS * 3_600_000).toISOString();
}
