// El servidor de la demo, en Node, con el supabase-js y el código de subida de la app.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';

import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { createClient } from '@supabase/supabase-js';

import { SYNCED_TABLES } from '../../server/tables';
import { applyWrite } from '../../src/data/upload';
import { DemoServer } from './DemoServer';
import { DEMO_ORIGIN, type PhoneId } from './protocol';

const MIGRATIONS = join(__dirname, '../../supabase/migrations');
const readMigrations = () =>
  readdirSync(MIGRATIONS)
    .sort()
    .map((f) => readFileSync(join(MIGRATIONS, f), 'utf8'));

type Session = { access_token: string; user: { id: string } };
type Row = { op: string; object_type: string; object_id: string; data: string | null };

let db: PGlite;
let server: DemoServer;
const sessions = {} as Record<PhoneId, Session>;

/** supabase-js de verdad; solo cambia el transporte, como en el navegador. */
function clientFor(phone: PhoneId, session: Session) {
  return createClient(DEMO_ORIGIN, 'demo', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const headers = Object.fromEntries(new Headers(init?.headers).entries());
        const { status, body } = await server.request(phone, {
          url: String(input),
          method: init?.method ?? 'GET',
          headers: { ...headers, authorization: `Bearer ${session.access_token}` },
          body: typeof init?.body === 'string' ? init.body : null,
        });
        return new Response(body, { status });
      },
    },
  });
}

/** Lo que recibiría un teléfono recién instalado con esa sesión. */
async function download(phone: PhoneId, session: Session): Promise<Row[]> {
  const rows: Row[] = [];
  let stop: () => void = () => undefined;
  await new Promise<void>((resolve, reject) => {
    server
      .stream(
        phone,
        {
          url: `${DEMO_ORIGIN}/sync/stream`,
          method: 'POST',
          headers: { authorization: `Bearer ${session.access_token}` },
          body: '{"buckets":[]}',
        },
        {
          onLine: (text) => {
            const line = JSON.parse(text) as {
              data?: { data: Row[] };
              checkpoint_complete?: object;
            };
            if (line.data) rows.push(...line.data.data);
            if (line.checkpoint_complete) resolve();
          },
          onClose: () => reject(new Error('se cortó')),
        },
      )
      .then((s) => (stop = s), reject);
  });
  stop();
  return rows;
}

const itemId = async (name: string) =>
  (await db.query<{ id: string }>('select id from public.items where name = $1', [name])).rows[0]!
    .id;

describe('servidor de la demo', () => {
  before(async () => {
    db = await PGlite.create({ extensions: { pgcrypto } });
    server = new DemoServer(db, readMigrations());
    sessions.ana = (await server.session('ana')) as Session;
    sessions.luis = (await server.session('luis')) as Session;
  });

  it('sincroniza las mismas tablas que sync-streams.yaml', () => {
    const yaml = readFileSync(join(__dirname, '../../powersync/sync-streams.yaml'), 'utf8');
    const tables = new Set([...yaml.matchAll(/FROM (\w+)/g)].map((m) => m[1]!));
    assert.deepEqual([...SYNCED_TABLES].sort(), [...tables].sort());
  });

  it('manda a cada quien su hogar, y nada a una cuenta ajena', async () => {
    const luis = await download('luis', sessions.luis);
    assert.ok(luis.some((r) => r.object_type === 'items'));
    const verified = await clientFor('ana', sessions.ana).auth.verifyOtp({
      email: 'extrana@example.test',
      token: '123456',
      type: 'email',
    });
    const stranger = verified.data.session as unknown as Session;
    const types = new Set((await download('ana', stranger)).map((r) => r.object_type));
    assert.deepEqual([...types].sort(), ['profiles', 'stores']);

    const error = await applyWrite(clientFor('ana', stranger), {
      kind: 'insert',
      table: 'lists',
      row: {
        id: crypto.randomUUID(),
        household_id: (await db.query<{ id: string }>('select id from public.households')).rows[0]!
          .id,
        name: 'Colada',
      },
    });
    assert.equal(error?.code, '42501');
  });

  it('aplica la política de conflictos de Postgres: gana quien palomeó primero', async () => {
    const id = await itemId('Jitomate');
    const patch = { status: 'bought', bought_at: new Date().toISOString() };
    for (const phone of ['luis', 'ana'] as const) {
      const write = { kind: 'update', table: 'items', id, patch } as const;
      assert.equal(await applyWrite(clientFor(phone, sessions[phone]), write), null);
    }
    const { rows } = await db.query<{ bought_by: string }>(
      'select bought_by from public.items where id = $1',
      [id],
    );
    assert.equal(rows[0]!.bought_by, sessions.luis.user.id);
  });

  it('«voy a» llega como aviso al otro teléfono y no a quien avisa', async () => {
    const received: string[] = [];
    server.onPush('ana', (m) => received.push(`ana: ${m.body}`));
    server.onPush('luis', (m) => received.push(`luis: ${m.body}`));
    const { rows } = await db.query<{ household: string; store: string }>(
      `select h.id as household, s.id as store from public.households h, public.stores s
       where s.slug = 'costco'`,
    );
    await applyWrite(clientFor('ana', sessions.ana), {
      kind: 'insert',
      table: 'store_trips',
      row: { id: crypto.randomUUID(), household_id: rows[0]!.household, store_id: rows[0]!.store },
    });
    await server.dispatchPush();
    assert.equal(received.length, 1);
    assert.match(received[0]!, /^luis: Ana va a Costco\. Hay \d+ pendientes ahí/);
  });

  it('en modo avión las peticiones fallan como sin red', async () => {
    server.setOnline('luis', false);
    await assert.rejects(download('luis', sessions.luis), /Failed to fetch/);
    server.setOnline('luis', true);
    assert.ok((await download('luis', sessions.luis)).length > 0);
  });
});
