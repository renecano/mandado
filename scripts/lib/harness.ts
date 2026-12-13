/**
 * Arnés de mediciones: clientes headless (SDK de PowerSync para Node + SQLite real) contra
 * un proyecto real de Supabase y una instancia real de PowerSync. Crea usuarios y datos
 * efímeros y los borra al terminar.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { cpus as cpus_, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

import { PowerSyncDatabase } from '@powersync/node';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { AppSchema } from '../../src/data/schema';
import { SYNC_OPTIONS } from '../../src/data/syncOptions';
import { createUploader, type DroppedWrite } from '../../src/data/upload';

export type Env = {
  supabaseUrl: string;
  anonKey: string;
  serviceKey: string;
  powersyncUrl: string;
};

export function loadEnv(): Env {
  try {
    process.loadEnvFile('.env');
  } catch {
    /* las variables pueden venir del entorno */
  }
  const need = (name: string, value: string | undefined) => {
    if (!value) throw new Error(`Falta la variable ${name} (ver .env.example y docs/SETUP.md)`);
    return value;
  };
  const e = process.env;
  return {
    supabaseUrl: need('EXPO_PUBLIC_SUPABASE_URL', e.EXPO_PUBLIC_SUPABASE_URL),
    anonKey: need('EXPO_PUBLIC_SUPABASE_ANON_KEY', e.EXPO_PUBLIC_SUPABASE_ANON_KEY),
    serviceKey: need('SUPABASE_SERVICE_ROLE_KEY', e.SUPABASE_SERVICE_ROLE_KEY),
    powersyncUrl: need('EXPO_PUBLIC_POWERSYNC_URL', e.EXPO_PUBLIC_POWERSYNC_URL),
  };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const CONNECT_TIMEOUT_MS = 30_000;

/** Solo estos correos los crea (y puede borrar) la suite de mediciones. */
export const BENCH_EMAIL = /^mandado-bench-.*@example\.test$/;

export type Stats = { n: number; min: number; p50: number; p95: number; max: number; mean: number };

/** Percentiles por rango más cercano (nearest-rank) sobre muestras en ms. */
export function stats(samples: number[]): Stats {
  const s = [...samples].sort((a, b) => a - b);
  const pct = (p: number) =>
    s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!;
  const round = (x: number) => Math.round(x * 10) / 10;
  return {
    n: s.length,
    min: round(s[0]!),
    p50: round(pct(50)),
    p95: round(pct(95)),
    max: round(s[s.length - 1]!),
    mean: round(s.reduce((a, b) => a + b, 0) / s.length),
  };
}

export type TestUser = { id: string; email: string; password: string };

export class Harness {
  readonly admin: SupabaseClient;
  readonly dir = mkdtempSync(join(tmpdir(), 'mandado-bench-'));
  private users: TestUser[] = [];
  private households: string[] = [];
  private clients: Client[] = [];

  constructor(readonly env: Env) {
    this.admin = createClient(env.supabaseUrl, env.serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async createUser(label: string): Promise<TestUser> {
    const email = `mandado-bench-${label}-${Date.now()}-${randomBytes(3).toString('hex')}@example.test`;
    const password = randomBytes(18).toString('base64url');
    const { data, error } = await this.admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    const user = { id: data.user.id, email, password };
    this.users.push(user);
    return user;
  }

  async client(label: string, user: TestUser): Promise<Client> {
    const sb = createClient(this.env.supabaseUrl, this.env.anonKey, {
      auth: { persistSession: false, autoRefreshToken: true },
    });
    const { error } = await sb.auth.signInWithPassword({
      email: user.email,
      password: user.password,
    });
    if (error) throw new Error(`signIn ${label}: ${error.message}`);
    const db = new PowerSyncDatabase({
      schema: AppSchema,
      database: { dbFilename: `${label}.db`, dbLocation: this.dir },
    });
    await db.init();
    const c = new Client(label, user, sb, db, this.env.powersyncUrl);
    this.clients.push(c);
    return c;
  }

  /** A crea el hogar (RPC) y B se une con una invitación real (RPC), como en la app. */
  async createHouseholdWithMember(owner: Client, member: Client) {
    const { data: hid, error } = await owner.sb.rpc('create_household', {
      p_name: 'Hogar de prueba (bench)',
      p_list_name: 'Lista bench',
    });
    if (error) throw new Error(`create_household: ${error.message}`);
    this.households.push(hid as string);
    const { data: inv, error: e2 } = await owner.sb.rpc('create_invitation', {
      p_household_id: hid,
    });
    if (e2) throw new Error(`create_invitation: ${e2.message}`);
    const { data: acc, error: e3 } = await member.sb.rpc('accept_invitation', {
      p_code: (inv as { code: string }).code,
    });
    if (e3 || (acc as { status: string }).status !== 'ok') {
      throw new Error(`accept_invitation: ${e3?.message ?? JSON.stringify(acc)}`);
    }
    const { data: list } = await this.admin
      .from('lists')
      .select('id')
      .eq('household_id', hid as string)
      .single();
    return { householdId: hid as string, listId: (list as { id: string }).id };
  }

  trackHousehold(id: string) {
    this.households.push(id);
  }

  async cleanup() {
    for (const c of this.clients) await c.close().catch(() => undefined);
    for (const h of this.households) await this.admin.from('households').delete().eq('id', h);
    for (const u of this.users) await this.admin.auth.admin.deleteUser(u.id);
    rmSync(this.dir, { recursive: true, force: true });
  }
}

export class Client {
  readonly dropped: DroppedWrite[] = [];

  constructor(
    readonly label: string,
    readonly user: TestUser,
    readonly sb: SupabaseClient,
    readonly db: PowerSyncDatabase,
    private readonly powersyncUrl: string,
  ) {}

  async connect() {
    await this.db.connect({
      ...SYNC_OPTIONS,
      powerSyncEndpoint: this.powersyncUrl,
      authenticator: {
        resolveCredentials: async () => {
          const { data } = await this.sb.auth.getSession();
          if (!data.session) throw new Error('sin sesión');
          return data.session.access_token;
        },
      },
      upload: createUploader(this.sb, (d) => this.dropped.push(d)),
    });
    await this.waitForFirstSync();
  }

  /** Sin límite, un error de configuración (p. ej. de auth) dejaría el script colgado. */
  private async waitForFirstSync() {
    const signal = AbortSignal.timeout(CONNECT_TIMEOUT_MS);
    await this.db.waitForFirstSync(signal);
    if (!signal.aborted) return;
    const cause = this.db.currentStatus.dataFlowStatus.downloadError?.message ?? 'sin detalle';
    throw new Error(
      `${this.label}: PowerSync no sincronizó en ${CONNECT_TIMEOUT_MS / 1000} s. ${cause} ` +
        '(revisa docs/SETUP.md, sección PowerSync)',
    );
  }

  async disconnect() {
    await this.db.disconnect();
  }

  async pending(): Promise<number> {
    return (await this.db.getUploadQueueStats()).count;
  }

  async waitForQueueEmpty(timeoutMs = 60_000) {
    const t0 = Date.now();
    while ((await this.pending()) > 0) {
      if (Date.now() - t0 > timeoutMs) throw new Error(`${this.label}: la cola no se vació`);
      await sleep(100);
    }
  }

  /**
   * Resuelve con performance.now() en cuanto la consulta local cumple el predicado
   * (dirigido por eventos de cambio, sin sondeo, para no sumar granularidad a la medición).
   */
  waitFor<T extends Record<string, unknown>>(
    sql: string,
    params: unknown[],
    predicate: (rows: T[]) => boolean,
    timeoutMs = 30_000,
  ): Promise<number> {
    return new Promise((resolve, reject) => {
      const ac = new AbortController();
      const timer = setTimeout(() => {
        ac.abort();
        reject(new Error(`${this.label}: tiempo agotado esperando ${sql}`));
      }, timeoutMs);
      this.db.watch(
        sql,
        params,
        {
          onResult: (res) => {
            const rows = (res.rows?._array ?? []) as T[];
            if (predicate(rows)) {
              const t = performance.now();
              clearTimeout(timer);
              ac.abort();
              resolve(t);
            }
          },
          onError: (e) => {
            clearTimeout(timer);
            reject(e);
          },
        },
        { signal: ac.signal },
      );
    });
  }

  async close() {
    await this.db.close();
  }
}

export function environmentInfo() {
  const cpus = cpus_();
  return {
    date: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    cpu: `${cpus[0]?.model ?? 'desconocida'} (${cpus.length} hilos)`,
    ramGB: Math.round(totalmem() / 1024 ** 3),
  };
}
