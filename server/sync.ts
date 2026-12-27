import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';

import type { Db } from './db';
import { SYNCED_TABLES } from './tables';

/**
 * Servicio de sincronización para una función sin memoria (Vercel) sobre Neon. Habla el protocolo de
 * PowerSync (líneas NDJSON) con el SDK real del teléfono.
 *
 * No guarda un historial de cambios: parte lo que ve cada persona en paquetes (tabla y mes de alta)
 * cuyo nombre incluye el hash de su contenido. Si algo cambia, cambia el nombre, y el teléfono baja
 * solo ese paquete y descarta el anterior. Qué ve cada quien lo decide RLS.
 */
export type Line = Record<string, unknown>;
type Op = {
  op_id: string;
  op: 'PUT';
  object_type: string;
  object_id: string;
  checksum: number;
  data: string;
};
export type Bucket = { name: string; checksum: number; ops: Op[] };
export type Snapshot = { version: string; buckets: Bucket[] };

const OPS_PER_LINE = 500;
/** `last_op_id` tiene que ser mayor que cualquier `op_id` de un paquete y nunca bajar. */
const LAST_OP_BASE = 1_000_000_000n;
const ROWS_SQL = SYNCED_TABLES.map(
  (table) =>
    `select '${table}' as "table", id::text as id, to_jsonb(t)::text as data,
       coalesce(left(coalesce(to_jsonb(t) ->> 'created_at', to_jsonb(t) ->> 'joined_at'), 7), '') as month
     from public.${table} t`,
).join('\nunion all\n');

type Row = { table: string; id: string; data: string; month: string };

export function toBuckets(rows: readonly Row[]): Bucket[] {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = `${row.table}:${row.month}`;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups].map(([key, group]) => {
    group.sort((a, b) => (a.id < b.id ? -1 : 1));
    const hash = createHash('sha256');
    let checksum = 0;
    const ops = group.map((row, i): Op => {
      hash.update(`${row.id}\n${row.data}\n`);
      const own = crc32(`${row.table}/${row.id}/${row.data}`);
      checksum = (checksum + own) >>> 0;
      return {
        op_id: String(i + 1),
        op: 'PUT',
        object_type: row.table,
        object_id: row.id,
        checksum: own,
        data: row.data,
      };
    });
    return { name: `${key}:${hash.digest('hex').slice(0, 24)}`, checksum, ops };
  });
}

export async function readSnapshot(db: Db, userId: string): Promise<Snapshot> {
  return db.transaction(async (tx) => {
    // Una sola foto: la versión y las filas son del mismo instante.
    await tx.exec('set transaction isolation level repeatable read, read only');
    const { rows: state } = await tx.query<{ version: string }>(
      'select version::text as version from mandado.state',
    );
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, role: 'authenticated' }),
    ]);
    await tx.exec('set local role authenticated');
    const { rows } = await tx.query<Row>(ROWS_SQL);
    return { version: state[0]!.version, buckets: toBuckets(rows) };
  });
}

/** El teléfono terminó de subir: el próximo punto de control confirmará que ya incluye lo suyo. */
export async function writeCheckpoint(db: Db, userId: string): Promise<string> {
  const { rows } = await db.query<{ n: string }>(
    `insert into mandado.checkpoints as c (user_id, n) values ($1, 1)
     on conflict (user_id) do update set n = c.n + 1 returning n::text as n`,
    [userId],
  );
  return rows[0]!.n;
}

/** Lo que falta mandar para que el teléfono quede como la foto. Actualiza `sent`. */
export function* linesFor(snapshot: Snapshot, write: string, sent: Map<string, bigint>) {
  const lastOp = String(LAST_OP_BASE + BigInt(snapshot.version));
  yield {
    checkpoint: {
      last_op_id: lastOp,
      write_checkpoint: write,
      buckets: snapshot.buckets.map((b) => ({
        bucket: b.name,
        checksum: b.checksum,
        count: b.ops.length,
        priority: 3,
        subscriptions: [{ default: 0 }],
      })),
      streams: [{ name: 'mandado', is_default: true, errors: [] }],
    },
  } as Line;
  for (const bucket of snapshot.buckets) {
    const after = sent.get(bucket.name) ?? 0n;
    const start = after > BigInt(bucket.ops.length) ? bucket.ops.length : Number(after);
    for (let i = start; i < bucket.ops.length; i += OPS_PER_LINE) {
      const data = bucket.ops.slice(i, i + OPS_PER_LINE);
      const next = i + data.length;
      yield {
        data: {
          bucket: bucket.name,
          after: String(i),
          next_after: String(next),
          has_more: next < bucket.ops.length,
          data,
        },
      } as Line;
    }
  }
  yield { checkpoint_complete: { last_op_id: lastOp } } as Line;
  sent.clear();
  for (const b of snapshot.buckets) sent.set(b.name, BigInt(b.ops.length));
}

export type StreamOptions = {
  userId: string;
  /** Paquetes que el teléfono ya tiene: nombre y última operación. */
  known: { name: string; after: string }[];
  /** Cuándo vence el token (segundos). */
  expiresAt: number;
  signal: AbortSignal;
  pollMs?: number;
  maxMs?: number;
};

const KEEPALIVE_MS = 15_000;
const BUSY_MS = 60_000;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
}

/** Flujo abierto de un teléfono. Termina solo antes del límite de Vercel; el SDK se reconecta. */
export async function* stream(db: Db, options: StreamOptions): AsyncGenerator<Line> {
  const { userId, signal, expiresAt, pollMs = 1000, maxMs = 240_000 } = options;
  const sent = new Map(options.known.map((b) => [b.name, BigInt(b.after)]));
  const end = Math.min(Date.now() + maxMs, expiresAt * 1000);
  let version = '';
  let write = '';
  let lastLine = 0;
  let lastChange = Date.now();
  while (!signal.aborted && Date.now() < end) {
    const { rows } = await db.query<{ version: string; write: string }>(
      `select version::text as version, coalesce(
         (select n from mandado.checkpoints where user_id = $1), 0)::text as write
       from mandado.state`,
      [userId],
    );
    const now = rows[0]!;
    if (now.version !== version || now.write !== write) {
      // `write` se leyó antes que las filas: lo que confirma ya está en la foto.
      const snapshot = await readSnapshot(db, userId);
      yield* linesFor(snapshot, now.write, sent);
      version = snapshot.version;
      write = now.write;
      lastLine = lastChange = Date.now();
    } else if (Date.now() - lastLine >= KEEPALIVE_MS) {
      yield { token_expires_in: Math.max(0, Math.floor(expiresAt - Date.now() / 1000)) };
      lastLine = Date.now();
    }
    // Sin actividad se pregunta menos seguido.
    await sleep(Date.now() - lastChange > BUSY_MS ? pollMs * 3 : pollMs, signal);
  }
}
