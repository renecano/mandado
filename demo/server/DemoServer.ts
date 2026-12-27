import type { PGlite } from '@electric-sql/pglite';

import {
  composeMessage,
  type ClaimRow,
  type PushMessage,
} from '../../supabase/functions/_shared/push';
import { BOOTSTRAP_SQL, withoutMissingExtensions } from '../../server/bootstrap';
import { handleRest } from '../../server/postgrest';
import type { DemoBridge, PhoneId, StreamHandlers, WireRequest, WireResponse } from './protocol';
import { type SeedResult, seed } from './seed';
import { SyncService } from './syncService';

const ONE_YEAR = 365 * 24 * 3600;
const KEEPALIVE_MS = 10_000;
const PUSH_POLL_MS = 2_000;

const base64url = (value: unknown) =>
  btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

type Row = { id: string; email: string };

/** Sesión con la forma que devuelve Supabase Auth. El token no va firmado: nadie más lo ve. */
export function sessionFor(user: Row) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated' };
  const token = [
    base64url({ alg: 'HS256', typ: 'JWT' }),
    base64url({ ...claims, iat: now, exp: now + ONE_YEAR }),
    base64url('demo'),
  ].join('.');
  return {
    access_token: token,
    token_type: 'bearer',
    expires_in: ONE_YEAR,
    expires_at: now + ONE_YEAR,
    refresh_token: user.id,
    user: {
      id: user.id,
      email: user.email,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  };
}

function userIdFrom(headers: Record<string, string>): string | null {
  const payload = headers.authorization?.split(' ')[1]?.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    return (JSON.parse(json) as { sub?: string }).sub ?? null;
  } catch {
    return null;
  }
}

const reply = (status: number, body: unknown = null): WireResponse => ({
  status,
  body: body === null ? null : JSON.stringify(body),
});

/**
 * El backend de Mandado dentro del navegador: Postgres (PGlite) con las migraciones del repo, y
 * encima lo mínimo de Auth, PostgREST y PowerSync que la app necesita. Todo vive en memoria.
 */
export class DemoServer implements DemoBridge {
  private readonly sync: SyncService;
  private readonly online = new Map<PhoneId, boolean>();
  private readonly closers = new Map<PhoneId, Set<() => void>>();
  private readonly pushListeners = new Map<PhoneId, (message: PushMessage) => void>();
  private readonly startedAt: Promise<SeedResult>;
  /** La página lo usa para saber cuándo quitar la portada de carga. */
  onReady: (phone: PhoneId) => void = () => undefined;

  constructor(
    private readonly db: PGlite,
    migrations: readonly string[],
  ) {
    this.sync = new SyncService(db);
    this.startedAt = this.start(migrations);
  }

  private async start(migrations: readonly string[]): Promise<SeedResult> {
    await this.db.exec(BOOTSTRAP_SQL);
    for (const sql of migrations) await this.db.exec(withoutMissingExtensions(sql));
    return seed(this.db);
  }

  async session(phone: PhoneId) {
    return sessionFor((await this.startedAt)[phone]);
  }

  ready(phone: PhoneId): void {
    this.onReady(phone);
  }

  isOnline(phone: PhoneId): boolean {
    return this.online.get(phone) ?? true;
  }

  /** Modo avión: las peticiones de ese teléfono fallan y su flujo se corta. */
  setOnline(phone: PhoneId, online: boolean): void {
    this.online.set(phone, online);
    if (online) return;
    for (const close of [...(this.closers.get(phone) ?? [])]) close();
  }

  private async reach(phone: PhoneId): Promise<void> {
    await this.startedAt;
    if (!this.isOnline(phone)) throw new TypeError('Failed to fetch');
  }

  async request(phone: PhoneId, req: WireRequest): Promise<WireResponse> {
    await this.reach(phone);
    const url = new URL(req.url);
    if (url.pathname.startsWith('/auth/v1/')) return this.auth(url, req);

    const userId = userIdFrom(req.headers);
    if (url.pathname === '/write-checkpoint2.json') {
      if (!userId) return reply(401);
      return reply(200, { data: { write_checkpoint: await this.sync.writeCheckpoint(userId) } });
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      const { status, body } = await handleRest(this.db, {
        method: req.method,
        path: url.pathname.slice('/rest/v1/'.length) + url.search,
        prefer: req.headers.prefer ?? '',
        body: req.body ? JSON.parse(req.body) : null,
        userId,
      });
      if (status < 300) void this.sync.publishAll();
      return reply(status, body);
    }
    return reply(404, { message: `La demo no tiene ${url.pathname}` });
  }

  private async auth(url: URL, req: WireRequest): Promise<WireResponse> {
    const body = (req.body ? JSON.parse(req.body) : {}) as Record<string, string>;
    switch (url.pathname.slice('/auth/v1/'.length)) {
      case 'otp':
        return reply(200, {}); // No se manda ningún correo: cualquier código de 6 dígitos entra.
      case 'verify': {
        const { rows } = await this.db.query<Row>(
          `insert into auth.users (email) values ($1)
           on conflict (email) do update set email = excluded.email returning id, email`,
          [body.email],
        );
        return reply(200, sessionFor(rows[0]!));
      }
      case 'token': {
        const { rows } = await this.db.query<Row>(
          'select id, email from auth.users where id = $1',
          [body.refresh_token],
        );
        return rows[0]
          ? reply(200, sessionFor(rows[0]))
          : reply(400, { code: 'refresh_token_not_found', message: 'La cuenta ya no existe' });
      }
      case 'logout':
        return reply(204);
      default:
        return reply(404, { message: 'no disponible en la demo' });
    }
  }

  async stream(phone: PhoneId, req: WireRequest, handlers: StreamHandlers): Promise<() => void> {
    await this.reach(phone);
    const userId = userIdFrom(req.headers);
    if (!userId) throw new Error('sin sesión');
    const body = JSON.parse(req.body ?? '{}') as { buckets?: { name: string; after: string }[] };
    const known = body.buckets?.find((b) => b.name === `demo["${userId}"]`);
    const send = (line: Record<string, unknown>) => handlers.onLine(`${JSON.stringify(line)}\n`);

    const unsubscribe = this.sync.open(userId, Number(known?.after ?? 0), send);
    const beat = setInterval(() => send({ token_expires_in: ONE_YEAR }), KEEPALIVE_MS);
    const closers = this.closers.get(phone) ?? new Set();
    this.closers.set(phone, closers);
    const stop = () => {
      clearInterval(beat);
      unsubscribe();
      closers.delete(close);
    };
    const close = () => {
      stop();
      handlers.onClose();
    };
    closers.add(close);
    return stop;
  }

  onPush(phone: PhoneId, listener: (message: PushMessage) => void): () => void {
    this.pushListeners.set(phone, listener);
    return () => this.pushListeners.delete(phone);
  }

  /**
   * Hace el papel de pg_cron y la Edge Function: reparte con `claim_notifications()` y redacta con
   * el mismo código que en producción. El token es `ExponentPushToken[demo-<teléfono>]`.
   */
  async dispatchPush(): Promise<PushMessage[]> {
    await this.startedAt;
    const { rows } = await this.db.query<ClaimRow>('select * from public.claim_notifications()');
    const messages = rows.map(composeMessage);
    for (const message of messages) {
      const phone = /\[demo-(\w+)\]/.exec(message.to)?.[1] as PhoneId | undefined;
      if (phone && this.isOnline(phone)) this.pushListeners.get(phone)?.(message);
    }
    return messages;
  }

  startPushLoop(): void {
    setInterval(() => void this.dispatchPush().catch((e) => console.warn(e)), PUSH_POLL_MS);
  }
}
