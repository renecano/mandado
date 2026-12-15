/** Qué pasa con cada hogar al borrar la cuenta (lo mismo que hace `delete_my_account` en el servidor). */

export const MEMBERSHIPS_QUERY = `
  SELECT h.id AS id, h.name AS name,
         (SELECT COUNT(*) FROM household_members x WHERE x.household_id = h.id) AS members
  FROM households h
  JOIN household_members m ON m.household_id = h.id
  WHERE m.user_id = ?
  ORDER BY h.name COLLATE NOCASE`;

export type MembershipRow = { id: string; name: string; members: number };

export type DeletionPlan = {
  /** Hogares donde eres la única persona: se borran completos, con todo lo que tienen. */
  erased: string[];
  /** Hogares con más personas: se quedan para ellas, sin tu nombre. */
  kept: string[];
};

export function planDeletion(rows: MembershipRow[]): DeletionPlan {
  const erased: string[] = [];
  const kept: string[] = [];
  for (const row of rows) (Number(row.members) <= 1 ? erased : kept).push(row.name);
  return { erased, kept };
}

/** La confirmación es escribir la palabra: tocar un botón por error no basta para borrar todo. */
export const CONFIRM_WORD = 'BORRAR';

export function isConfirmed(typed: string): boolean {
  return typed.trim().toLocaleUpperCase('es-MX') === CONFIRM_WORD;
}
