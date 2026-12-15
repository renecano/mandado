import type { CommonPowerSyncDatabase } from '@powersync/common';

/**
 * Datos para las sugerencias de recompra. La predicción se calcula en el teléfono a partir de
 * `purchases` (solo lectura, escrita por el servidor); lo único que se escribe aquí son los descartes.
 */
type Db = Pick<CommonPowerSyncDatabase, 'execute' | 'get'>;

export type PurchaseDayRow = {
  item_key: string;
  item_name: string;
  purchased_on: string;
  store_id: string | null;
  unit_price: number | null;
};

export const PURCHASE_DAYS_QUERY = `
  SELECT item_key, item_name, purchased_on, store_id, unit_price
  FROM purchases
  WHERE household_id = ? AND deleted_at IS NULL
  ORDER BY purchased_on, created_at`;

/** Categoría más reciente que el hogar le ha puesto a un producto (por nombre). */
export const ITEM_CATEGORIES_QUERY = `
  SELECT name, category FROM items WHERE household_id = ? ORDER BY created_at`;

export const PENDING_NAMES_QUERY = `
  SELECT name FROM items WHERE household_id = ? AND status = 'pending' AND deleted_at IS NULL`;

export type DismissalRow = { item_key: string; dismissed_on: string };

export const DISMISSALS_QUERY = `
  SELECT item_key, dismissed_on FROM restock_dismissals WHERE household_id = ?`;

/** Se guarda con el día local para que surta efecto de inmediato; el servidor fija el definitivo. */
export async function dismissSuggestion(
  db: Db,
  input: { householdId: string; userId: string; itemKey: string; itemName: string; day: string },
): Promise<void> {
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id');
  await db.execute(
    `INSERT INTO restock_dismissals (id, household_id, item_key, item_name, dismissed_by, dismissed_on, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.householdId,
      input.itemKey,
      input.itemName,
      input.userId,
      input.day,
      new Date().toISOString(),
    ],
  );
}
