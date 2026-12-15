import type { CommonPowerSyncDatabase } from '@powersync/common';

import { setBought } from './itemsRepo';
import { setItemStorePrice } from './storesRepo';

/**
 * Tickets confirmados y su historial. Como el resto, escribe en el SQLite local y PowerSync lo
 * sube (sirve sin conexión). La foto NO se guarda: lo único que persiste es lo que la persona
 * confirmó en la pantalla de revisión.
 */
type Db = Pick<
  CommonPowerSyncDatabase,
  'execute' | 'get' | 'getAll' | 'getOptional' | 'writeTransaction'
>;

const now = () => new Date().toISOString();

export type SavedLine = {
  raw: string | null;
  description: string;
  quantity: number;
  unitPrice: number | null;
  total: number;
  /** Artículo pendiente que esta compra cubre; null si es un renglón suelto. */
  itemId: string | null;
};

export type SaveReceiptInput = {
  householdId: string;
  userId: string;
  storeId: string | null;
  /** Nombre leído del ticket cuando no hay tienda del catálogo ni propia. */
  storeText: string | null;
  /** `YYYY-MM-DD` */
  purchasedOn: string;
  total: number | null;
  source?: 'scan' | 'manual';
  lines: SavedLine[];
};

/**
 * Guarda el ticket y, en la misma transacción local:
 *  - marca como comprados los artículos emparejados,
 *  - guarda el precio por tienda (solo si el ticket es más reciente que el precio que ya había).
 * El historial de compras (`purchases`) lo escribe el servidor al recibir los renglones.
 */
export async function saveReceipt(db: Db, input: SaveReceiptInput): Promise<string> {
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id');
  const ts = now();
  await db.writeTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO receipts
         (id, household_id, store_id, store_text, purchased_on, total, source, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.householdId,
        input.storeId,
        input.storeId ? null : (input.storeText?.slice(0, 80) ?? null),
        input.purchasedOn,
        input.total,
        input.source ?? 'scan',
        input.userId,
        ts,
        ts,
      ],
    );

    let position = 0;
    for (const line of input.lines) {
      const lineId = (await tx.get<{ id: string }>('SELECT uuid() AS id')).id;
      await tx.execute(
        `INSERT INTO receipt_lines
           (id, receipt_id, household_id, position, raw_text, description, quantity, unit_price, line_total, matched_item_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          lineId,
          id,
          input.householdId,
          position++,
          line.raw?.slice(0, 300) ?? null,
          line.description.trim().slice(0, 120),
          line.quantity,
          line.unitPrice,
          line.total,
          line.itemId,
          ts,
        ],
      );
      if (!line.itemId) continue;
      await setBought(tx, line.itemId, true, input.userId);
      if (input.storeId) {
        const unit = line.unitPrice ?? Math.round((line.total / line.quantity) * 100) / 100;
        const current = await tx.getOptional<{ price_date: string | null }>(
          'SELECT price_date FROM item_stores WHERE item_id = ? AND store_id = ? AND deleted_at IS NULL',
          [line.itemId, input.storeId],
        );
        if (!current?.price_date || current.price_date <= input.purchasedOn) {
          await setItemStorePrice(tx, {
            itemId: line.itemId,
            storeId: input.storeId,
            householdId: input.householdId,
            price: unit,
            date: input.purchasedOn,
          });
        }
      }
    }
  });
  return id;
}

/** Solo borrado lógico; el servidor retira las compras que el ticket generó. */
export async function deleteReceipt(db: Db, receiptId: string): Promise<void> {
  const ts = now();
  await db.execute(
    'UPDATE receipts SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
    [ts, ts, receiptId],
  );
}

export type ReceiptRow = {
  id: string;
  purchased_on: string;
  total: number | null;
  store_name: string | null;
  line_count: number;
  created_by_name: string | null;
};

export const RECEIPTS_QUERY = `
  SELECT r.id, r.purchased_on, r.total,
         COALESCE(s.name, r.store_text) AS store_name,
         (SELECT COUNT(*) FROM receipt_lines l WHERE l.receipt_id = r.id) AS line_count,
         p.display_name AS created_by_name
  FROM receipts r
  LEFT JOIN stores s ON s.id = r.store_id
  LEFT JOIN profiles p ON p.id = r.created_by
  WHERE r.household_id = ? AND r.deleted_at IS NULL
  ORDER BY r.purchased_on DESC, r.created_at DESC`;

export type ReceiptLineRow = {
  id: string;
  description: string;
  quantity: number;
  unit_price: number | null;
  line_total: number;
  matched_item_name: string | null;
};

export const RECEIPT_LINES_QUERY = `
  SELECT l.id, l.description, l.quantity, l.unit_price, l.line_total,
         i.name AS matched_item_name
  FROM receipt_lines l LEFT JOIN items i ON i.id = l.matched_item_id
  WHERE l.receipt_id = ?
  ORDER BY l.position`;

/** Pendientes de todas las listas del hogar: contra qué se empareja el ticket. */
export const PENDING_ITEMS_QUERY = `
  SELECT id, name, quantity, unit FROM items
  WHERE household_id = ? AND status = 'pending' AND deleted_at IS NULL
  ORDER BY name`;

export type PendingRow = { id: string; name: string; quantity: number; unit: string };

export type PurchaseRow = {
  id: string;
  item_key: string;
  item_name: string;
  store_id: string | null;
  quantity: number;
  unit_price: number | null;
  purchased_on: string;
  source: 'manual' | 'receipt';
};

export const PURCHASES_QUERY = `
  SELECT id, item_key, item_name, store_id, quantity, unit_price, purchased_on, source
  FROM purchases WHERE household_id = ? AND deleted_at IS NULL
  ORDER BY purchased_on DESC`;
