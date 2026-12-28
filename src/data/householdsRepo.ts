import type { CommonPowerSyncDatabase } from '@powersync/common';

type Db = Pick<CommonPowerSyncDatabase, 'execute' | 'get' | 'getAll' | 'getOptional'>;

export type HouseholdRow = { id: string; name: string };
export type ListRow = { id: string; household_id: string; name: string };
export type MemberRow = {
  id: string;
  user_id: string;
  role: 'owner' | 'member';
  display_name: string | null;
  avatar_color: string | null;
};
export type ProfileRow = { id: string; display_name: string; avatar_color: string };

const now = () => new Date().toISOString();

export const HOUSEHOLDS_QUERY = 'SELECT id, name FROM households ORDER BY created_at, id';
export const HOUSEHOLD_QUERY = 'SELECT id, name FROM households WHERE id = ?';
export const LISTS_QUERY =
  'SELECT id, household_id, name FROM lists WHERE household_id = ? AND deleted_at IS NULL ORDER BY created_at, id';
/** Cada lista con lo que le falta y los últimos artículos agregados, para reconocerla sin abrirla. */
export type ListSummaryRow = ListRow & { pending: number; preview: string | null };
export const LIST_SUMMARIES_QUERY = `
  SELECT l.id, l.household_id, l.name,
    (SELECT count(*) FROM items i
      WHERE i.list_id = l.id AND i.status = 'pending' AND i.deleted_at IS NULL) AS pending,
    (SELECT group_concat(name, ', ') FROM (
      SELECT i.name FROM items i
      WHERE i.list_id = l.id AND i.status = 'pending' AND i.deleted_at IS NULL
      ORDER BY i.created_at DESC, i.id LIMIT 5)) AS preview
  FROM lists l
  WHERE l.household_id = ? AND l.deleted_at IS NULL
  ORDER BY l.created_at, l.id`;
export const MEMBERS_QUERY = `
  SELECT m.id, m.user_id, m.role, p.display_name, p.avatar_color
  FROM household_members m
  LEFT JOIN profiles p ON p.id = m.user_id
  WHERE m.household_id = ?
  ORDER BY m.joined_at, m.id`;
export const PROFILE_QUERY = 'SELECT id, display_name, avatar_color FROM profiles WHERE id = ?';

export async function createList(db: Db, householdId: string, name: string): Promise<string> {
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id');
  const ts = now();
  await db.execute(
    'INSERT INTO lists (id, household_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    [id, householdId, name.trim(), ts, ts],
  );
  return id;
}

export async function softDeleteList(db: Db, listId: string): Promise<void> {
  const ts = now();
  await db.execute(
    'UPDATE lists SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
    [ts, ts, listId],
  );
}

export async function updateProfileLocal(
  db: Db,
  userId: string,
  patch: Partial<Pick<ProfileRow, 'display_name' | 'avatar_color'>>,
): Promise<void> {
  const current = await db.getOptional<ProfileRow>(PROFILE_QUERY, [userId]);
  if (!current) return;
  const sets: string[] = [];
  const params: string[] = [];
  for (const key of ['display_name', 'avatar_color'] as const) {
    const value = patch[key];
    if (value !== undefined && value !== current[key]) {
      sets.push(`${key} = ?`);
      params.push(value);
    }
  }
  if (sets.length === 0) return;
  sets.push('updated_at = ?');
  params.push(now(), userId);
  await db.execute(`UPDATE profiles SET ${sets.join(', ')} WHERE id = ?`, params);
}
