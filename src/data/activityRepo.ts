import type { ActivityKind } from '@/features/activity/format';

/** Historial del hogar (solo lectura: lo escriben triggers del servidor). */
export type ActivityRow = {
  id: string;
  kind: ActivityKind;
  actor_id: string | null;
  actor_name: string | null;
  item_name: string | null;
  store_name: string | null;
  created_at: string;
};

export const ACTIVITY_LIMIT = 300;

export const ACTIVITY_QUERY = `
  SELECT a.id, a.kind, a.actor_id, p.display_name AS actor_name, a.item_name, a.store_name,
         a.created_at
  FROM activity_log a LEFT JOIN profiles p ON p.id = a.actor_id
  WHERE a.household_id = ?
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT ${ACTIVITY_LIMIT}`;
