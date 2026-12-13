/**
 * Borra los usuarios y hogares efímeros que haya dejado una medición interrumpida. Solo toca
 * cuentas `mandado-bench-*@example.test` y los hogares que ellas crearon.
 * Uso: npm run bench:cleanup
 */
import { createClient } from '@supabase/supabase-js';

import { BENCH_EMAIL, loadEnv } from './lib/harness';

async function main() {
  const env = loadEnv();
  const admin = createClient(env.supabaseUrl, env.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    ids.push(...data.users.filter((u) => BENCH_EMAIL.test(u.email ?? '')).map((u) => u.id));
    if (data.users.length < 200) break;
  }
  if (ids.length === 0) {
    console.log('No hay restos de mediciones.');
    return;
  }
  const households = await admin.from('households').delete().in('created_by', ids).select('id');
  if (households.error) throw new Error(households.error.message);
  for (const id of ids) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(error.message);
  }
  console.log(`Borrados: ${households.data.length} hogares y ${ids.length} usuarios de medición.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
