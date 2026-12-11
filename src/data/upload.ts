import type { CrudEntry, MutationUploader } from '@powersync/common';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Subida de la cola local a Supabase (PostgREST) con el JWT del usuario: las RLS de
 * Postgres validan cada escritura. Solo se suben columnas que el cliente puede escribir;
 * created_at/updated_at los fija el servidor.
 */
const INSERT_COLUMNS: Record<string, readonly string[]> = {
  lists: ['household_id', 'name', 'deleted_at'],
  items: [
    'list_id',
    'household_id',
    'name',
    'quantity',
    'unit',
    'category',
    'note',
    'status',
    'added_by',
    'bought_by',
    'bought_at',
    'deleted_at',
  ],
};

const PATCH_COLUMNS: Record<string, readonly string[]> = {
  profiles: ['display_name', 'avatar_color'],
  lists: ['name', 'deleted_at'],
  items: [
    'name',
    'quantity',
    'unit',
    'category',
    'note',
    'status',
    'bought_by',
    'bought_at',
    'deleted_at',
  ],
};

export type PlannedWrite =
  | { kind: 'insert'; table: string; row: Record<string, unknown> }
  | { kind: 'update'; table: string; id: string; patch: Record<string, unknown> };

function pick(data: Record<string, unknown> | undefined, columns: readonly string[]) {
  const out: Record<string, unknown> = {};
  for (const c of columns) if (data && c in data) out[c] = data[c];
  return out;
}

/** Traduce una operación de la cola a una escritura; null si no está permitida (se descarta). */
export function planWrite(
  entry: Pick<CrudEntry, 'op' | 'table' | 'id' | 'opData'>,
): PlannedWrite | null {
  const data = entry.opData as Record<string, unknown> | undefined;
  if (entry.op === 'PUT') {
    const cols = INSERT_COLUMNS[entry.table];
    if (!cols) return null;
    return { kind: 'insert', table: entry.table, row: { id: entry.id, ...pick(data, cols) } };
  }
  if (entry.op === 'PATCH') {
    const cols = PATCH_COLUMNS[entry.table];
    if (!cols) return null;
    const patch = pick(data, cols);
    if (Object.keys(patch).length === 0) return null;
    return { kind: 'update', table: entry.table, id: entry.id, patch };
  }
  return null; // DELETE no se usa: el borrado es lógico (deleted_at)
}

/**
 * Errores que reintentar no arregla (violación de restricciones, RLS, datos inválidos,
 * reglas de negocio). Se descartan para no bloquear la cola. El resto (red, 5xx, JWT
 * vencido) se reintenta.
 */
export function isFatalWriteError(error: { code?: string | null }): boolean {
  const code = error.code ?? '';
  return /^(22|23|42|P0)/.test(code);
}

type WriteError = { code?: string | null; message: string };

export async function applyWrite(
  client: SupabaseClient,
  w: PlannedWrite,
): Promise<WriteError | null> {
  if (w.kind === 'insert') {
    // ON CONFLICT DO NOTHING: reintentar tras una subida parcial es idempotente.
    const { error } = await client
      .from(w.table)
      .upsert(w.row, { onConflict: 'id', ignoreDuplicates: true });
    return error;
  }
  const { error } = await client.from(w.table).update(w.patch).eq('id', w.id);
  return error;
}

export type DroppedWrite = {
  write: PlannedWrite | null;
  entry: Pick<CrudEntry, 'op' | 'table' | 'id'>;
  reason: string;
};

export function createUploader(
  client: SupabaseClient,
  onDropped?: (d: DroppedWrite) => void,
): MutationUploader {
  return async ({ database }) => {
    for (;;) {
      const tx = await database.getNextCrudTransaction();
      if (!tx) return;
      for (const entry of tx.crud) {
        const write = planWrite(entry);
        if (!write) {
          onDropped?.({ write, entry, reason: 'operación no permitida' });
          continue;
        }
        const error = await applyWrite(client, write);
        if (!error) continue;
        if (isFatalWriteError(error)) {
          onDropped?.({ write, entry, reason: error.message });
          continue;
        }
        throw new Error(error.message); // PowerSync reintenta
      }
      await tx.complete();
    }
  };
}
