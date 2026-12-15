import type { CommonPowerSyncDatabase } from '@powersync/common';

/**
 * Comentarios por artículo. Se escriben en el SQLite local (funcionan sin conexión) y PowerSync
 * los sube. Solo se agregan y se borran (borrado lógico, solo los propios): el servidor no
 * permite editar el texto.
 */
type Db = Pick<CommonPowerSyncDatabase, 'execute' | 'get' | 'getAll'>;

export const MAX_COMMENT = 1000;

export type CommentRow = {
  id: string;
  item_id: string;
  author_id: string;
  body: string;
  created_at: string;
  author_name: string | null;
  author_color: string | null;
};

export const COMMENTS_QUERY = `
  SELECT c.id, c.item_id, c.author_id, c.body, c.created_at,
         p.display_name AS author_name, p.avatar_color AS author_color
  FROM item_comments c LEFT JOIN profiles p ON p.id = c.author_id
  WHERE c.item_id = ? AND c.deleted_at IS NULL
  ORDER BY c.created_at, c.id`;

/** Devuelve el id, o null si el texto está vacío o es demasiado largo. */
export async function addComment(
  db: Db,
  input: { itemId: string; householdId: string; userId: string; body: string },
): Promise<string | null> {
  const body = input.body.trim();
  if (body.length === 0 || body.length > MAX_COMMENT) return null;
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id');
  const ts = new Date().toISOString();
  await db.execute(
    `INSERT INTO item_comments (id, item_id, household_id, author_id, body, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, input.itemId, input.householdId, input.userId, body, ts, ts],
  );
  return id;
}

/** Solo borra comentarios de `userId`: el servidor también lo exige. */
export async function deleteComment(db: Db, commentId: string, userId: string): Promise<void> {
  const ts = new Date().toISOString();
  await db.execute(
    `UPDATE item_comments SET deleted_at = ?, updated_at = ?
     WHERE id = ? AND author_id = ? AND deleted_at IS NULL`,
    [ts, ts, commentId, userId],
  );
}
