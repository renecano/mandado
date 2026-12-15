/**
 * Cuentas efímeras para las pruebas E2E (Maestro en GitHub Actions).
 *   create   → crea mandado-e2e-<id>@example.test con contraseña aleatoria y escribe las líneas
 *              E2E_EMAIL=… y E2E_PASSWORD=… (más `::add-mask::` para que el log no muestre la contraseña).
 *   cleanup  → borra los hogares y las cuentas `mandado-e2e-*@example.test` que hayan quedado.
 * Solo toca ese patrón de correo.
 */
import { randomBytes } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

import { loadEnv } from './lib/harness';

export const E2E_EMAIL = /^mandado-e2e-[a-z0-9-]+@example\.test$/;

async function main(mode: string | undefined) {
  const env = loadEnv();
  const admin = createClient(env.supabaseUrl, env.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (mode === 'create') {
    const email = `mandado-e2e-${randomBytes(6).toString('hex')}@example.test`;
    const password = randomBytes(18).toString('base64url');
    const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw new Error(error.message);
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
