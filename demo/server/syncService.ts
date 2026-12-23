import type { PGlite } from '@electric-sql/pglite';

import { asUser } from './postgrest';

/**
 * Servicio de sincronización mínimo que habla el protocolo de PowerSync (líneas NDJSON). El
 * cliente del otro lado es el SDK real, con su cola de subida y su SQLite.
 *
 * Qué recibe cada quien lo decide RLS: se lee cada tabla como esa persona. Es la misma regla que
 * `powersync/sync-streams.yaml` (una prueba del repo comprueba que coinciden).
 */
export const SYNCED_TABLES = [
  'profiles',
  'households',
  'household_members',
  'lists',
  'items',
  'stores',
  'item_stores',
  'store_trips',
  'notification_prefs',
  'item_comments',
  'activity_log',
  'receipts',
  'receipt_lines',
  'purchases',
  'restock_dismissals',
] as const;

type Op = {
  op_id: string;
  op: 'PUT' | 'REMOVE';
  object_type: string;
  object_id: string;
  checksum: number;
  data: string | null;
};

type Bucket = { ops: Op[]; rows: Map<string, string> };
export type Line = Record<string, unknown>;
type Stream = { userId: string; sent: number; checkpoint: number; send: (line: Line) => void };

export class SyncService {
  private buckets = new Map<string, Bucket>();
  private streams = new Set<Stream>();
  private lastOp = 0;
  private writeCheckpoints = new Map<string, number>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly db: PGlite) {}

  /** Abre un flujo. `after` es la última operación que ese teléfono ya tiene guardada. */
  open(userId: string, after: number, send: (line: Line) => void): () => void {
    const stream: Stream = { userId, sent: after, checkpoint: -1, send };
    this.streams.add(stream);
    void this.publish(userId);
    return () => this.streams.delete(stream);
  }

  /** Vuelve a leer lo que ve cada persona conectada y manda lo que cambió. */
  async publishAll(): Promise<void> {
    const users = new Set([...this.streams].map((s) => s.userId));
    for (const userId of users) await this.publish(userId);
  }

  /** El teléfono terminó de subir: el siguiente punto de control confirma que ya incluye lo suyo. */
  async writeCheckpoint(userId: string): Promise<string> {
    const next = (this.writeCheckpoints.get(userId) ?? 0) + 1;
    this.writeCheckpoints.set(userId, next);
    void this.publish(userId);
    return String(next);
  }

  private publish(userId: string): Promise<void> {
    const run = this.queue.then(async () => {
      const bucket = await this.refresh(userId);
      for (const s of this.streams) if (s.userId === userId) this.flush(s, bucket);
    });
    this.queue = run.catch((e) => console.warn('[demo] sync', e));
    return run;
  }

  private async refresh(userId: string): Promise<Bucket> {
    const bucket = this.buckets.get(userId) ?? { ops: [], rows: new Map<string, string>() };
    this.buckets.set(userId, bucket);
    const seen = new Set<string>();
    await asUser(this.db, userId, async (tx) => {
      for (const table of SYNCED_TABLES) {
        const { rows } = await tx.query<{ id: string; data: string }>(
          `select id::text as id, to_jsonb(t)::text as data from public.${table} t`,
        );
        for (const row of rows) {
          const key = `${table}/${row.id}`;
          seen.add(key);
          if (bucket.rows.get(key) === row.data) continue;
          bucket.rows.set(key, row.data);
          bucket.ops.push(this.op('PUT', table, row.id, row.data));
        }
      }
    });
    for (const key of [...bucket.rows.keys()]) {
      if (seen.has(key)) continue;
      bucket.rows.delete(key);
      const [table = '', id = ''] = key.split('/');
      bucket.ops.push(this.op('REMOVE', table, id, null));
    }
    return bucket;
  }

  private op(op: Op['op'], table: string, id: string, data: string | null): Op {
    const checksum = Math.floor(Math.random() * 0xffffffff);
    return { op_id: String(++this.lastOp), op, object_type: table, object_id: id, checksum, data };
  }

  private flush(stream: Stream, bucket: Bucket): void {
    const last = bucket.ops.length > 0 ? Number(bucket.ops[bucket.ops.length - 1]!.op_id) : 0;
    const write = this.writeCheckpoints.get(stream.userId) ?? 0;
    if (stream.sent === last && stream.checkpoint === write) return;
    const name = `demo["${stream.userId}"]`;
    stream.send({
      checkpoint: {
        last_op_id: String(last),
        write_checkpoint: String(write),
        buckets: [
          {
            bucket: name,
            checksum: bucket.ops.reduce((sum, o) => (sum + o.checksum) >>> 0, 0),
            count: bucket.ops.length,
            priority: 3,
            subscriptions: [{ default: 0 }],
          },
        ],
        streams: [{ name: 'demo', is_default: true, errors: [] }],
      },
    });
    const data = bucket.ops.filter((o) => Number(o.op_id) > stream.sent);
    if (data.length > 0) {
      stream.send({
        data: {
          bucket: name,
          after: String(stream.sent),
          has_more: false,
          next_after: String(last),
          data,
        },
      });
    }
    stream.send({ checkpoint_complete: { last_op_id: String(last) } });
    stream.sent = last;
    stream.checkpoint = write;
  }
}
