// El backend de la app web por HTTP, con el supabase-js y el SDK de PowerSync reales. Corre sobre
// PGlite; con TEST_DATABASE_URL usa un Postgres de verdad (una base vacía, dueño sin superusuario).
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PowerSyncDatabase } from '@powersync/node';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Pool } from 'pg';

import { AppSchema } from '../src/data/schema';
import { createUploader } from '../src/data/upload';
import { createHandler } from './app';
import { type Db, fromPool } from './db';
import { migrate } from './migrate';
import { readMigrations } from './migrationFiles';
import { readSnapshot } from './sync';

const migrations = readMigrations(join(__dirname, '..'));
const PASSWORD = 'una frase larga';
let db: Db;
let http: Server;
let url: string;
const closers: (() => Promise<unknown>)[] = [];

const client = (): SupabaseClient =>
  createClient(url, 'web', { auth: { persistSession: false, autoRefreshToken: false } });

async function signUp(email: string, invite?: string) {
  const supabase = client();
  const result = await supabase.auth.signUp({
    email,
    password: PASSWORD,
    options: { data: { invite } },
  });
  return { supabase, ...result };
}

/** Un teléfono: SQLite real y el SDK de PowerSync conectado a este servidor. */
async function phone(supabase: SupabaseClient) {
  const { data } = await supabase.auth.getSession();
  const device = new PowerSyncDatabase({
    schema: AppSchema,
    // El SDK abre un solo flujo por nombre de archivo: cada teléfono necesita el suyo.
    database: {
      dbFilename: `${crypto.randomUUID()}.db`,
      dbLocation: mkdtempSync(join(tmpdir(), 'mandado-')),
    },
  });
  closers.push(() => device.close());
  await device.connect({
    powerSyncEndpoint: url,
    authenticator: { resolveCredentials: async () => data.session!.access_token },
    upload: createUploader(supabase),
    retryDelayMs: 200,
  });
  await device.waitForFirstSync({ signal: AbortSignal.timeout(15_000) });
  return device;
}

async function until(check: () => Promise<boolean>, what: string) {
  const end = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > end) assert.fail(`no pasó a tiempo: ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

const names = async (device: PowerSyncDatabase) =>
  (await device.getAll<{ name: string }>('select name from items order by name')).map(
    (r) => r.name,
  );

describe('backend de la app web', () => {
  before(async () => {
    if (process.env.TEST_DATABASE_URL) {
      const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
      db = fromPool(pool);
      closers.push(() => pool.end());
    } else {
      const lite = await PGlite.create({ extensions: { pgcrypto } });
      db = lite;
      closers.push(() => lite.close());
    }
    assert.equal((await migrate(db, migrations)).length, migrations.length + 1);
    http = createServer(createHandler(db, { pollMs: 50, maxMs: 3000 })).listen(0);
    await new Promise((r) => http.once('listening', r));
    url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  });

  after(async () => {
    for (const close of closers.reverse()) await close();
    http.closeAllConnections();
    http.close();
  });

  it('las migraciones no se repiten', async () => {
    assert.deepEqual(await migrate(db, migrations), []);
  });

  it('de la primera cuenta a dos teléfonos con la misma lista', async () => {
    const rene = await signUp('uno@example.test');
    assert.equal(rene.error, null);

    // Ya hay una cuenta: sin invitación no se entra.
    assert.equal((await signUp('colado@example.test')).error?.code, 'signup_disabled');
    assert.equal((await signUp('colado@example.test', 'ZZZZZZ')).error?.code, 'signup_disabled');

    const made = await rene.supabase.rpc('create_household', {
      p_name: 'Casa',
      p_list_name: 'Lista',
    });
    assert.equal(made.error, null);
    const invite = await rene.supabase.rpc('create_invitation', { p_household_id: made.data });
    const ana = await signUp('dos@example.test', (invite.data as { code: string }).code);
    assert.equal(ana.error, null);

    const a = await phone(rene.supabase);
    const b = await phone(ana.supabase);
    const list = await b.get<{ id: string; household_id: string }>('select * from lists');
    assert.equal(list.household_id, made.data);

    const add = (device: PowerSyncDatabase, name: string, who: string) =>
      device.execute(
        `insert into items (id, list_id, household_id, name, quantity, status, added_by, category, created_at)
         values (uuid(), ?, ?, ?, 1, 'pending', ?, 'otros', ?)`,
        [list.id, list.household_id, name, who, new Date().toISOString()],
      );
    await add(a, 'Leche', rene.data.user!.id);
    await until(async () => (await names(b)).includes('Leche'), 'Leche en el otro teléfono');

    // Sin conexión se sigue escribiendo; al volver, se junta.
    await b.disconnect();
    await add(b, 'Pan', ana.data.user!.id);
    await add(a, 'Huevo', rene.data.user!.id);
    assert.deepEqual(await names(b), ['Leche', 'Pan']);
    const session = (await ana.supabase.auth.getSession()).data.session!;
    await b.connect({
      powerSyncEndpoint: url,
      authenticator: { resolveCredentials: async () => session.access_token },
      upload: createUploader(ana.supabase),
      retryDelayMs: 200,
    });
    for (const device of [a, b])
      await until(async () => (await names(device)).length === 3, 'los tres artículos en ambos');

    // El flujo se corta a los 3 s (como el límite de Vercel) y sigue llegando lo nuevo.
    await new Promise((r) => setTimeout(r, 3500));
    await add(b, 'Café', ana.data.user!.id);
    await until(async () => (await names(a)).includes('Café'), 'Café después del corte');

    // Quien sale del hogar deja de ver la lista.
    await rene.supabase
      .from('household_members')
      .delete()
      .eq(
        'id',
        (
          await a.get<{ id: string }>('select id from household_members where user_id = ?', [
            ana.data.user!.id,
          ])
        ).id,
      );
    await until(async () => (await names(b)).length === 0, 'lista vacía para quien salió');
  });

  it('una cuenta ajena no ve ni escribe en el hogar', async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.households');
    const { rows: users } = await db.query<{ id: string }>(
      `select id from auth.users where email = 'dos@example.test'`,
    );
    const seen = await readSnapshot(db, users[0]!.id);
    const tables = new Set(seen.buckets.map((x) => x.name.split(':')[0]));
    assert.deepEqual([...tables].sort(), ['profiles', 'stores']);
    const ana = client();
    await ana.auth.signInWithPassword({ email: 'DOS@example.test ', password: PASSWORD });
    const { error } = await ana
      .from('lists')
      .upsert({ id: crypto.randomUUID(), household_id: rows[0]!.id, name: 'Colada' });
    assert.equal(error?.code, '42501');
  });

  it('renueva la sesión, la cierra y rechaza tokens alterados', async () => {
    const supabase = client();
    const { data } = await supabase.auth.signInWithPassword({
      email: 'uno@example.test',
      password: PASSWORD,
    });
    const token = data.session!.refresh_token;
    const again = await client().auth.refreshSession({ refresh_token: token });
    assert.equal(again.error, null);
    assert.equal(again.data.user?.id, data.user?.id);

    const [head, , signature] = data.session!.access_token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: data.user!.id, exp: 9999999999 }));
    const res = await fetch(`${url}/sync/stream`, {
      method: 'POST',
      headers: { authorization: `Token ${head}.${forged.toString('base64url')}.${signature}` },
      body: '{}',
    });
    assert.equal(res.status, 401);

    await supabase.auth.signOut({ scope: 'local' });
    const dead = await client().auth.refreshSession({ refresh_token: token });
    assert.equal(dead.error?.code, 'refresh_token_not_found');
  });

  it('frena a quien adivina contraseñas', async () => {
    const attempt = () =>
      client().auth.signInWithPassword({ email: 'uno@example.test', password: 'incorrecta' });
    for (let i = 0; i < 10; i++) assert.equal((await attempt()).error?.code, 'invalid_credentials');
    assert.equal((await attempt()).error?.code, 'over_request_rate_limit');
  });

  it('borrar la cuenta la quita del servidor', async () => {
    const supabase = client();
    const { data } = await supabase.auth.signInWithPassword({
      email: 'dos@example.test',
      password: PASSWORD,
    });
    assert.equal((await supabase.rpc('delete_my_account')).error, null);
    const { rows } = await db.query('select 1 from auth.users where id = $1', [data.user!.id]);
    assert.equal(rows.length, 0);
  });
});
