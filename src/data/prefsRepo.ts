import type { CommonPowerSyncDatabase } from '@powersync/common';

/**
 * Preferencias de avisos de la persona. Sin fila todo está activado (igual que en el servidor,
 * que decide con `coalesce(pref, true)`). El id de la fila es el id del usuario.
 */
type Db = Pick<CommonPowerSyncDatabase, 'execute' | 'getOptional'>;

export const PREF_KEYS = ['items_added', 'store_trips', 'comments'] as const;
export type PrefKey = (typeof PREF_KEYS)[number];
export type Prefs = Record<PrefKey, boolean>;

export const DEFAULT_PREFS: Prefs = { items_added: true, store_trips: true, comments: true };

export const PREFS_QUERY =
  'SELECT items_added, store_trips, comments FROM notification_prefs WHERE id = ?';

type PrefsRow = Record<PrefKey, number | null>;

export function prefsFromRow(row: Partial<PrefsRow> | null | undefined): Prefs {
  if (!row) return DEFAULT_PREFS;
  const out = { ...DEFAULT_PREFS };
  for (const key of PREF_KEYS)
    if (row[key] !== null && row[key] !== undefined) out[key] = row[key] !== 0;
  return out;
}

export async function getPrefs(db: Db, userId: string): Promise<Prefs> {
  return prefsFromRow(await db.getOptional<PrefsRow>(PREFS_QUERY, [userId]));
}

export async function setPref(db: Db, userId: string, key: PrefKey, value: boolean): Promise<void> {
  if (!PREF_KEYS.includes(key)) throw new Error(`preferencia desconocida: ${key}`);
  const ts = new Date().toISOString();
  const existing = await db.getOptional<{ id: string }>(
    'SELECT id FROM notification_prefs WHERE id = ?',
    [userId],
  );
  if (existing) {
    await db.execute(
      `UPDATE notification_prefs SET ${key} = ?, updated_at = ? WHERE id = ? AND ${key} IS NOT ?`,
      [value ? 1 : 0, ts, userId, value ? 1 : 0],
    );
    return;
  }
  const values = { ...DEFAULT_PREFS, [key]: value };
  await db.execute(
    `INSERT INTO notification_prefs (id, items_added, store_trips, comments, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, +values.items_added, +values.store_trips, +values.comments, ts, ts],
  );
}
