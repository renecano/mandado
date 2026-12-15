import type { CommonPowerSyncDatabase } from '@powersync/common';
import type { Href } from 'expo-router';

type Db = Pick<CommonPowerSyncDatabase, 'getOptional'>;

/**
 * A dónde lleva tocar un aviso. `data` viene del servidor (supabase/functions/_shared/push.ts);
 * no se confía en él más allá de armar una ruta interna con ids que luego la pantalla valida
 * contra la base local.
 */
export async function hrefForNotification(db: Db, data: unknown): Promise<Href | null> {
  if (typeof data !== 'object' || data === null) return null;
  const { type, householdId, storeId, itemId } = data as Record<string, unknown>;
  if (typeof householdId !== 'string' || !UUID.test(householdId)) return null;

  if (type === 'store_trip' && typeof storeId === 'string' && UUID.test(storeId)) {
    return {
      pathname: '/shop/[householdId]/[storeId]',
      params: { householdId, storeId },
    } as Href;
  }
  if (type === 'comment' && typeof itemId === 'string' && UUID.test(itemId)) {
    return { pathname: '/comments/[itemId]', params: { itemId } } as Href;
  }
  if (type === 'items_added' || type === 'comment') {
    const list = await db.getOptional<{ id: string }>(
      `SELECT id FROM lists WHERE household_id = ? AND deleted_at IS NULL
       ORDER BY created_at, id LIMIT 1`,
      [householdId],
    );
    if (list) return { pathname: '/list/[id]', params: { id: list.id } } as Href;
  }
  return { pathname: '/household/[id]', params: { id: householdId } } as Href;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
