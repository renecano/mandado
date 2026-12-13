/**
 * Aislamiento entre hogares con servicios reales: una persona ajena no recibe filas por sync
 * ni puede leer/escribir por la API (RLS), y sus escrituras locales indebidas se rechazan.
 * Uso: npm run check:isolation
 */
import { writeFileSync } from 'node:fs';

import { createClient } from '@supabase/supabase-js';

import { addItem } from '../src/data/itemsRepo';
import { environmentInfo, Harness, loadEnv, sleep } from './lib/harness';

const checks: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail?: string) => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`);
};

async function count(
  db: { get: <T>(s: string, p?: unknown[]) => Promise<T> },
  sql: string,
  params: unknown[] = [],
) {
  return (await db.get<{ n: number }>(sql, params)).n;
}

async function main() {
  const env = loadEnv();
  const h = new Harness(env);
  try {
    const ana = await h.createUser('a');
    const beto = await h.createUser('b');
    const carla = await h.createUser('c');
    const A = await h.client('A', ana);
    const B = await h.client('B', beto);
    const C = await h.client('C', carla);

    const h1 = await h.createHouseholdWithMember(A, B);
    // Carla crea su propio hogar.
    const { data: h2id, error } = await C.sb.rpc('create_household', {
      p_name: 'Hogar ajeno',
      p_list_name: 'Ajena',
    });
    if (error) throw new Error(error.message);
    h.trackHousehold(h2id as string);
    const { data: l2 } = await h.admin
      .from('lists')
      .select('id')
      .eq('household_id', h2id as string)
      .single();
    const list2 = (l2 as { id: string }).id;

    await A.connect();
    await C.connect();
    const secret = await addItem(A.db, {
      listId: h1.listId,
      householdId: h1.householdId,
      userId: ana.id,
      name: 'Secreto de Ana',
    });
    await addItem(C.db, {
      listId: list2,
      householdId: h2id as string,
      userId: carla.id,
      name: 'Cosa de Carla',
    });
    await A.waitForQueueEmpty();
    await C.waitForQueueEmpty();
    await sleep(3000); // margen para que PowerSync entregue todo lo que fuera a entregar

    // --- Sync: Carla no recibe nada de H1
    check(
      'sync: Carla no recibe artículos de otro hogar',
      (await count(C.db, 'SELECT COUNT(*) AS n FROM items WHERE household_id = ?', [
        h1.householdId,
      ])) === 0,
    );
    check(
      'sync: Carla no recibe listas de otro hogar',
      (await count(C.db, 'SELECT COUNT(*) AS n FROM lists WHERE household_id = ?', [
        h1.householdId,
      ])) === 0,
    );
    check(
      'sync: Carla solo ve su hogar',
      (await count(C.db, 'SELECT COUNT(*) AS n FROM households')) === 1,
    );
    check(
      'sync: Carla solo ve su membresía',
      (await count(C.db, 'SELECT COUNT(*) AS n FROM household_members')) === 1,
    );
    check(
      'sync: Carla solo ve su propio perfil',
      (await count(C.db, 'SELECT COUNT(*) AS n FROM profiles')) === 1,
    );
    check(
      'sync: Ana no recibe nada del hogar de Carla',
      (await count(A.db, 'SELECT COUNT(*) AS n FROM items WHERE household_id = ?', [h2id])) === 0,
    );
    check(
      'sync: Ana ve los perfiles de su hogar (ella y Beto)',
      (await count(A.db, 'SELECT COUNT(*) AS n FROM profiles')) === 2,
    );

    // --- API (RLS)
    const read = await C.sb.from('items').select('id').eq('household_id', h1.householdId);
    check(
      'RLS: Carla lee 0 artículos de otro hogar por la API',
      !read.error && (read.data ?? []).length === 0,
    );
    const upd = await C.sb.from('items').update({ name: 'Hackeado' }).eq('id', secret).select('id');
    const { data: after } = await h.admin.from('items').select('name').eq('id', secret).single();
    check(
      'RLS: Carla no puede editar artículos ajenos',
      (upd.data ?? []).length === 0 && (after as { name: string }).name === 'Secreto de Ana',
    );
    const inc = await C.sb.rpc('increment_item_quantity', { p_item_id: secret, p_delta: 5 });
    const { data: qty } = await h.admin.from('items').select('quantity').eq('id', secret).single();
    check(
      'RPC: Carla no puede sumar cantidad a artículos ajenos',
      !!inc.error && Number((qty as { quantity: number }).quantity) === 1,
      inc.error?.code,
    );
    const restore = await C.sb.rpc('restore_item', { p_item_id: secret });
    check('RPC: Carla no puede restaurar artículos ajenos', !!restore.error, restore.error?.code);
    const invites = await C.sb.rpc('list_invitations', { p_household_id: h1.householdId });
    const own = await A.sb.rpc('list_invitations', { p_household_id: h1.householdId });
    check(
      'RPC: solo el owner ve quién entró con las invitaciones del hogar',
      !invites.error &&
        (invites.data as unknown[]).length === 0 &&
        ((own.data ?? []) as { uses: unknown[] }[]).some((i) => i.uses.length === 1),
    );
    const ins = await C.sb
      .from('items')
      .insert({ list_id: h1.listId, household_id: h1.householdId, name: 'Intruso' });
    check('RLS: Carla no puede insertar en la lista de otro hogar', !!ins.error, ins.error?.code);
    const anon = createClient(env.supabaseUrl, env.anonKey, { auth: { persistSession: false } });
    const anonRead = await anon.from('items').select('id');
    check(
      'RLS: sin sesión no se lee nada',
      !!anonRead.error || (anonRead.data ?? []).length === 0,
      anonRead.error?.code,
    );

    // --- Escritura local indebida de Carla: la cola la sube con su JWT y el servidor la rechaza
    await addItem(C.db, {
      listId: h1.listId,
      householdId: h1.householdId,
      userId: carla.id,
      name: 'Intruso local',
    });
    await C.waitForQueueEmpty();
    const { data: intruso } = await h.admin.from('items').select('id').eq('name', 'Intruso local');
    check(
      'subida: el servidor rechaza la escritura local indebida y la cola no se bloquea',
      (intruso ?? []).length === 0 && C.dropped.length >= 1,
      `descartadas: ${C.dropped.length}`,
    );

    const out = { environment: environmentInfo(), checks, passed: checks.every((c) => c.ok) };
    writeFileSync('docs/results/isolation.json', JSON.stringify(out, null, 2) + '\n');
    if (!out.passed) process.exitCode = 1;
  } finally {
    await h.cleanup();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
