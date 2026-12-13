import type { PlannedWrite } from '../upload';

/**
 * Modelo en memoria del servidor: reproduce la política de la migración
 * `20261211000005_conflict_policy.sql` y la suma de `…0007_quantity_increments.sql` y `…0008_restore_item.sql` (ADR 0003). La fuente de verdad son los triggers de
 * Postgres, probados con pgTAP; este modelo permite probar con clientes SQLite reales qué
 * operaciones emite cada cliente y que, aplicadas en cualquier orden de llegada, el
 * resultado es el documentado.
 */
export type ServerItem = Record<string, unknown> & {
  id: string;
  status: 'pending' | 'bought';
  bought_by: string | null;
  bought_at: string | null;
  deleted_at: string | null;
  deleted_by?: string | null;
};

export class ServerModel {
  rows = new Map<string, ServerItem>();
  private appliedOps = new Set<string>();

  seed(row: ServerItem) {
    this.rows.set(row.id, { ...row });
  }

  apply(write: PlannedWrite, actor: string, now = new Date()) {
    if (write.kind === 'insert') {
      if (!this.rows.has(String(write.row.id)))
        this.rows.set(String(write.row.id), write.row as ServerItem);
      return;
    }
    const old = this.rows.get(write.id);
    if (!old) return;
    const deleted = old.deleted_at !== null;
    if (write.kind === 'restore') {
      // RPC restore_item (migración 0008): solo quien borró puede deshacer.
      if (!deleted || (old.deleted_by != null && old.deleted_by !== actor)) return;
      this.rows.set(write.id, { ...old, deleted_at: null, deleted_by: null });
      return;
    }
    if (write.kind === 'increment') {
      // RPC increment_item_quantity (migración 0007): suma atómica, una sola vez por opId.
      if (this.appliedOps.has(write.opId)) return;
      this.appliedOps.add(write.opId);
      this.rows.set(write.id, { ...old, quantity: Number(old.quantity) + write.delta });
      return;
    }
    const next: ServerItem = { ...old, ...write.patch } as ServerItem;
    // 1) El borrado gana en visibilidad; los demás cambios se guardan en la fila oculta.
    if (deleted) {
      next.deleted_at = old.deleted_at;
      next.deleted_by = old.deleted_by;
    } else {
      next.deleted_by = next.deleted_at === null ? null : actor;
    }
    if (old.status === 'bought' && next.status === 'bought') {
      next.bought_by = old.bought_by; // 2) gana la primera en llegar
      next.bought_at = old.bought_at;
    }
    if (old.status === 'pending' && next.status === 'bought') {
      next.bought_by = actor; // 3) la compra se atribuye a quien la sube
      const at = next.bought_at ? new Date(next.bought_at) : now;
      next.bought_at = (at > now ? now : at).toISOString();
    }
    this.rows.set(write.id, next); // 4) por campo: último en llegar gana
  }
}
