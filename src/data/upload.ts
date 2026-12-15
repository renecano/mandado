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
  // Fase 2. created_by / user_id / price_by los pone el servidor (default auth.uid() o trigger).
  stores: ['household_id', 'name', 'kind', 'deleted_at'],
  item_stores: ['item_id', 'store_id', 'household_id', 'price', 'price_date', 'deleted_at'],
  store_trips: ['household_id', 'store_id'],
  notification_prefs: ['items_added', 'store_trips', 'comments'],
  // author_id lo fija el servidor (default auth.uid(); la RLS exige que sea quien sube).
  item_comments: ['item_id', 'household_id', 'body'],
  // created_by lo fija el servidor (default auth.uid()); household_id de los renglones, el trigger.
  receipts: ['household_id', 'store_id', 'store_text', 'purchased_on', 'total', 'source'],
  // La clave del producto, el autor y el día los fija el servidor.
  restock_dismissals: ['household_id', 'item_name'],
  receipt_lines: [
    'receipt_id',
    'household_id',
    'position',
    'raw_text',
    'description',
    'quantity',
    'unit_price',
    'line_total',
    'matched_item_id',
  ],
};

/**
 * Filas cuyo id es determinista (mismo artículo + misma tienda desde dos teléfonos): la segunda
 * inserción se mezcla con la primera en lugar de descartarse, para no perder el precio que
 * puso la segunda persona.
 */
const MERGE_ON_INSERT: ReadonlySet<string> = new Set(['item_stores']);

/** SQLite guarda los booleanos como 0/1; Postgres los espera como boolean. */
const BOOLEAN_COLUMNS: Record<string, readonly string[]> = {
  notification_prefs: ['items_added', 'store_trips', 'comments'],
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
  stores: ['name', 'kind', 'deleted_at'],
  item_stores: ['price', 'price_date', 'deleted_at'],
  store_trips: ['ended_at'],
  notification_prefs: ['items_added', 'store_trips', 'comments'],
  // Un comentario solo se puede borrar (no se edita).
  item_comments: ['deleted_at'],
  // Un ticket solo se puede borrar; sus renglones no se editan.
  receipts: ['deleted_at'],
};

export type PlannedWrite =
  | { kind: 'insert'; table: string; row: Record<string, unknown>; merge?: boolean }
  | { kind: 'update'; table: string; id: string; patch: Record<string, unknown> }
  | { kind: 'increment'; table: 'items'; id: string; delta: number; opId: string }
  | { kind: 'restore'; table: 'items'; id: string };

/** Lo que el repositorio deja en `_metadata` para operaciones que no son un UPDATE común. */
type Operation = { op: 'increment'; delta: number; opId: string } | { op: 'restore' };

function parseOperation(metadata: string): Operation | null {
  try {
    const m = JSON.parse(metadata) as { op?: string; delta?: unknown; opId?: string };
    if (m.op === 'restore') return { op: 'restore' };
    if (m.op === 'increment' && typeof m.delta === 'number' && m.delta > 0 && m.opId) {
      return { op: 'increment', delta: m.delta, opId: m.opId };
    }
  } catch {
    /* metadata ilegible */
  }
  return null;
}

function pick(data: Record<string, unknown> | undefined, columns: readonly string[]) {
  const out: Record<string, unknown> = {};
  for (const c of columns) if (data && c in data) out[c] = data[c];
  return out;
}

function toPostgresTypes(table: string, row: Record<string, unknown>) {
  for (const column of BOOLEAN_COLUMNS[table] ?? []) {
    if (column in row && row[column] !== null && row[column] !== undefined) {
      row[column] = Boolean(row[column]);
    }
  }
  return row;
}

/** Traduce una operación de la cola a una escritura; null si no está permitida (se descarta). */
export function planWrite(
  entry: Pick<CrudEntry, 'op' | 'table' | 'id' | 'opData' | 'metadata'>,
): PlannedWrite | null {
  const data = entry.opData as Record<string, unknown> | undefined;
  if (entry.op === 'PUT') {
    const cols = INSERT_COLUMNS[entry.table];
    if (!cols) return null;
    const row = toPostgresTypes(entry.table, { id: entry.id, ...pick(data, cols) });
    return MERGE_ON_INSERT.has(entry.table)
      ? { kind: 'insert', table: entry.table, row, merge: true }
      : { kind: 'insert', table: entry.table, row };
  }
  if (entry.op === 'PATCH') {
    if (entry.metadata) {
      // Nunca se cae al PATCH: mandaría el valor absoluto y pisaría sumas ajenas.
      const operation = entry.table === 'items' ? parseOperation(entry.metadata) : null;
      if (!operation) return null;
      if (operation.op === 'restore') return { kind: 'restore', table: 'items', id: entry.id };
      const { delta, opId } = operation;
      return { kind: 'increment', table: 'items', id: entry.id, delta, opId };
    }
    const cols = PATCH_COLUMNS[entry.table];
    if (!cols) return null;
    const patch = toPostgresTypes(entry.table, pick(data, cols));
    if (Object.keys(patch).length === 0) return null;
    return { kind: 'update', table: entry.table, id: entry.id, patch };
  }
  return null; // DELETE no se usa: el borrado es lógico (deleted_at)
}

/**
 * Errores que reintentar no arregla: datos inválidos (22xxx), restricciones (23xxx), falta de
 * permiso con sesión (42501, RLS) y reglas de negocio (P0xxx). Se descartan para no bloquear
 * la cola. Todo lo demás se reintenta: red, 5xx, JWT vencido, petición sin sesión (401) o un
 * esquema del servidor que todavía no está al día (PGRST2xx, 42703…).
 */
export function isFatalWriteError(error: { code?: string | null; status?: number }): boolean {
  if (error.status === 401) return false;
  return /^(22\w{3}|23\w{3}|42501|P0\w{3})$/.test(error.code ?? '');
}

type WriteError = { code?: string | null; message: string; status?: number };

export async function applyWrite(
  client: SupabaseClient,
  w: PlannedWrite,
): Promise<WriteError | null> {
  const { error, status } = await send(client, w);
  return error ? { code: error.code, message: error.message, status } : null;
}

function send(client: SupabaseClient, w: PlannedWrite) {
  if (w.kind === 'insert') {
    // ON CONFLICT DO NOTHING: reintentar tras una subida parcial es idempotente. Con `merge`
    // (ids deterministas) la fila existente se actualiza con las columnas mandadas.
    return client.from(w.table).upsert(w.row, { onConflict: 'id', ignoreDuplicates: !w.merge });
  }
  if (w.kind === 'increment') {
    return client.rpc('increment_item_quantity', {
      p_item_id: w.id,
      p_delta: w.delta,
      p_op_id: w.opId,
    });
  }
  if (w.kind === 'restore') {
    // Si otra persona lo había borrado, la RPC devuelve false sin error: sigue borrado y la
    // sincronización lo vuelve a ocultar en este teléfono.
    return client.rpc('restore_item', { p_item_id: w.id });
  }
  return client.from(w.table).update(w.patch).eq('id', w.id);
}

export type DroppedWrite = {
  write: PlannedWrite | null;
  entry: Pick<CrudEntry, 'op' | 'table' | 'id'>;
  reason: string;
};

/**
 * `canUpload` responde si hay una sesión vigente del dueño de la cola. Sin ella no se sube
 * nada: supabase-js enviaría la llave anónima, el servidor lo rechazaría y se perdería el
 * cambio.
 */
export function createUploader(
  client: SupabaseClient,
  onDropped?: (d: DroppedWrite) => void,
  canUpload: () => Promise<boolean> = async () => true,
): MutationUploader {
  const requireSession = async () => {
    if (!(await canUpload())) throw new Error('Sin sesión: los cambios esperan en la cola');
  };
  return async ({ database }) => {
    for (;;) {
      const tx = await database.getNextCrudTransaction();
      if (!tx) return;
      for (const entry of tx.crud) {
        await requireSession();
        const write = planWrite(entry);
        if (!write) {
          onDropped?.({ write, entry, reason: 'operación no permitida' });
          continue;
        }
        const error = await applyWrite(client, write);
        if (!error) continue;
        if (isFatalWriteError(error)) {
          await requireSession(); // pudo vencer entre la comprobación y la petición
          onDropped?.({ write, entry, reason: error.message });
          continue;
        }
        throw new Error(error.message); // PowerSync reintenta
      }
      await tx.complete();
    }
  };
}
