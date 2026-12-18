/**
 * Cuentas efímeras para las pruebas E2E (Maestro en GitHub Actions).
 *   create   → crea mandado-e2e-<id>@example.test con contraseña aleatoria y escribe las líneas
 *              E2E_EMAIL=… y E2E_PASSWORD=… (más `::add-mask::` para que el log no muestre la contraseña).
 *              Además siembra el hogar «Casa Demo» con historial de compras (para que salgan sugerencias).
 *   cleanup  → borra los hogares y las cuentas `mandado-e2e-*@example.test` que hayan quedado.
 * Solo toca ese patrón de correo.
 */
import { randomBytes } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { loadEnv } from './lib/harness';

export const E2E_EMAIL = /^mandado-e2e-[a-z0-9-]+@example\.test$/;

/** Compras de ejemplo: [producto, cada cuántos días, hace cuántos días fue la última, precio]. */
const DEMO_HISTORY: [string, number, number, number][] = [
  ['Leche', 7, 8, 27.5],
  ['Huevo', 10, 11, 58],
  ['Tortillas', 4, 5, 24],
  ['Aguacate', 6, 1, 45],
];

/**
 * Crea «Casa Demo» con el RPC de la app (la persona de prueba queda como owner) y le agrega, con la llave
 * de servicio, el historial de compras que solo escribe el servidor. Así la pantalla de la lista ya trae
 * sugerencias de recompra reales (las calcula la app con esas compras).
 */
async function seedDemoHousehold(
  env: ReturnType<typeof loadEnv>,
  admin: SupabaseClient,
  userId: string,
  email: string,
  password: string,
) {
  // Nombre legible para las capturas del README (por defecto sería el correo).
  const named = await admin.from('profiles').update({ display_name: 'Ana' }).eq('id', userId);
  if (named.error) throw new Error(`sembrar: ${named.error.message}`);
  const user = createClient(env.supabaseUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signIn = await user.auth.signInWithPassword({ email, password });
  if (signIn.error) throw new Error(`sembrar: ${signIn.error.message}`);
  const made = await user.rpc('create_household', { p_name: 'Casa Demo', p_list_name: 'Súper' });
  if (made.error) throw new Error(`sembrar: ${made.error.message}`);
  const householdId = made.data as string;

  const costco = await admin.from('stores').select('id').eq('slug', 'costco').single();
  if (costco.error) throw new Error(costco.error.message);

  const day = 24 * 3600 * 1000;
  const rows: Record<string, unknown>[] = [];
  for (const [name, every, lastAgo, price] of DEMO_HISTORY) {
    const key = await admin.rpc('item_key', { p: name });
    if (key.error) throw new Error(key.error.message);
    for (let i = 0; i < 6; i++) {
      const when = new Date(Date.now() - (lastAgo + i * every) * day);
      rows.push({
        household_id: householdId,
        item_key: key.data,
        item_name: name,
        store_id: (costco.data as { id: string }).id,
        quantity: 1,
        unit_price: price,
        purchased_on: when.toISOString().slice(0, 10),
        source: 'manual',
        created_by: userId,
      });
    }
  }
  const { error } = await admin.from('purchases').insert(rows);
  if (error) throw new Error(`sembrar compras: ${error.message}`);
}

async function main(mode: string | undefined) {
  const env = loadEnv();
  const admin = createClient(env.supabaseUrl, env.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (mode === 'create') {
    const email = `mandado-e2e-${randomBytes(6).toString('hex')}@example.test`;
    const password = randomBytes(18).toString('base64url');
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error) throw new Error(error.message);
    await seedDemoHousehold(env, admin, created.user.id, email, password);
    console.log(`::add-mask::${password}`);
    console.log(`E2E_EMAIL=${email}`);
    console.log(`E2E_PASSWORD=${password}`);
    return;
  }

  if (mode === 'cleanup') {
    const ids: string[] = [];
    for (let page = 1; ; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw new Error(error.message);
      ids.push(...data.users.filter((u) => E2E_EMAIL.test(u.email ?? '')).map((u) => u.id));
      if (data.users.length < 200) break;
    }
    if (ids.length === 0) {
      console.log('No hay cuentas E2E que borrar.');
      return;
    }
    const members = await admin.from('household_members').select('household_id').in('user_id', ids);
    if (members.error) throw new Error(members.error.message);
    const houses = [...new Set(members.data.map((m) => m.household_id as string))];
    if (houses.length > 0) {
      const { error } = await admin.from('households').delete().in('id', houses);
      if (error) throw new Error(error.message);
    }
    for (const id of ids) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) throw new Error(error.message);
    }
    console.log(`Borrados: ${houses.length} hogares y ${ids.length} cuentas E2E.`);
    return;
  }

  throw new Error('Uso: tsx scripts/e2e-users.ts create|cleanup');
}

if (require.main === module) {
  main(process.argv[2]).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
