/**
 * Lado de la laptop de la medición de ida y vuelta desde el celular (ver docs/MEDICION_CELULAR.md).
 *
 *   npm run measure:phone -- --email tu@correo.com [--household <id>] [--samples 100]
 *
 * Crea una cuenta efímera `mandado-bench-phone-*@example.test`, la mete como miembro del hogar de PRUEBA del
 * celular y espera artículos `lat-*`. A cada uno lo palomea en cuanto le llega y anota en la nota cuánto tardó
 * en reaccionar. Al terminar quita la cuenta efímera (y con ella su membresía). Solo toca esa cuenta y los
 * artículos `lat-*` del hogar elegido; el correo que se le da solo se usa para buscar el hogar en tu proyecto.
 */
import { performance } from 'node:perf_hooks';

import { isProbeName, noteForTurnaround } from '../src/features/measure/rtt';
import { Harness, loadEnv, sleep } from './lib/harness';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg('email');
  if (!email) throw new Error('Falta --email (la cuenta del celular).');
  const expected = Number(arg('samples') ?? 100);
  const env = loadEnv();
  const h = new Harness(env);
  let userId: string | undefined;

  try {
    // 1) Hogar de prueba del celular.
    let householdId = arg('household');
    if (!householdId) {
      for (let page = 1; !userId; page++) {
        const { data, error } = await h.admin.auth.admin.listUsers({ page, perPage: 200 });
        if (error) throw new Error(error.message);
        userId = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id;
        if (data.users.length < 200) break;
      }
      if (!userId) throw new Error('No encontré esa cuenta en el proyecto.');
      const { data, error } = await h.admin
        .from('household_members')
        .select('household_id')
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
      if (data.length !== 1) {
        throw new Error(
          `La cuenta está en ${data.length} hogares; pasa --household <id> con el de PRUEBA (no uses uno real: se le agregan artículos).`,
        );
      }
      householdId = data[0]!.household_id as string;
    }

    // 2) Cuenta efímera de la laptop, miembro de ese hogar.
    const laptop = await h.createUser('phone');
    const { error: memberError } = await h.admin
      .from('household_members')
      .insert({ household_id: householdId, user_id: laptop.id, role: 'member' });
    if (memberError) throw new Error(`membresía: ${memberError.message}`);
    const client = await h.client('laptop', laptop);
    await client.connect();
    console.log(
      `Listo. Hogar ${householdId}. Esperando artículos "lat-*" del celular (Ctrl-C para salir)…`,
    );

    // 3) Responder a cada artículo de prueba.
    const seen = new Set<string>();
    let answered = 0;
    const turnarounds: number[] = [];
    let lastActivity = Date.now();
    const done = new Promise<void>((resolve) => {
      client.db.watch(
        `SELECT id, name FROM items WHERE household_id = ? AND status = 'pending' AND deleted_at IS NULL AND name LIKE 'lat-%'`,
        [householdId],
        {
          onResult: (res) => {
            const t0 = performance.now();
            for (const row of (res.rows?._array ?? []) as { id: string; name: string }[]) {
              if (seen.has(row.id) || !isProbeName(row.name)) continue;
              seen.add(row.id);
              const turnaround = performance.now() - t0;
              const ts = new Date().toISOString();
              void client.db
                .execute(
                  `UPDATE items SET status = 'bought', bought_by = ?, bought_at = ?, note = ?, updated_at = ? WHERE id = ?`,
                  [laptop.id, ts, noteForTurnaround(turnaround), ts, row.id],
                )
                .then(() => {
                  answered++;
                  turnarounds.push(turnaround);
                  lastActivity = Date.now();
                  if (answered % 10 === 0) console.log(`  respondidos ${answered}/${expected}`);
                  if (answered >= expected) resolve();
                });
            }
          },
        },
      );
      const idle = setInterval(() => {
        if (answered > 0 && Date.now() - lastActivity > 60_000) {
          clearInterval(idle);
          resolve();
        }
      }, 5_000);
    });
    const interrupted = new Promise<void>((r) => process.once('SIGINT', () => r()));
    await Promise.race([done, interrupted]);
    await client.waitForQueueEmpty().catch(() => undefined);
    await sleep(1_000);
    const sorted = [...turnarounds].sort((a, b) => a - b);
    console.log(
      `Respondí ${answered} artículos. Reacción local: p50 ${sorted[Math.floor(sorted.length / 2)]?.toFixed(1) ?? '-'} ms, ` +
        `máx. ${sorted.at(-1)?.toFixed(1) ?? '-'} ms. Los resultados de red los da el celular (botón Compartir).`,
    );
  } finally {
    await h.cleanup();
    console.log('Cuenta efímera borrada.');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
