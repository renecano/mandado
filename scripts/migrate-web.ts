import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { Pool } from 'pg';

import { fromPool } from '../server/db';
import { migrate } from '../server/migrate';
import { readMigrations } from '../server/migrationFiles';
import { readSnapshot } from '../server/sync';

/** Aplica las migraciones pendientes. En las vistas previas de Vercel no toca la base. */
export async function migrateFromEnv(): Promise<void> {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) return console.log('Sin DATABASE_URL: no se tocó ninguna base.');
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production')
    return console.log('Vista previa: no se aplican migraciones.');
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const applied = await migrate(fromPool(pool), readMigrations(join(__dirname, '..')));
    console.log(applied.length ? `Migraciones: ${applied.join(', ')}` : 'Base al día.');
  } finally {
    await pool.end();
  }
  await checkAccess(process.env.DATABASE_URL ?? url);
}

/**
 * Lee como lo haría un teléfono, por la misma conexión que usa la app. Alguien sin hogar solo
 * debe ver el catálogo de tiendas; si ve algo más o la lectura falla, el despliegue se detiene y
 * sigue la versión anterior.
 */
async function checkAccess(url: string): Promise<void> {
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const { buckets } = await readSnapshot(fromPool(pool), randomUUID());
    const leaked = buckets
      .flatMap((bucket) => bucket.ops)
      .some((op) => op.object_type !== 'stores' || JSON.parse(op.data).household_id !== null);
    if (leaked) throw new Error('La base muestra datos a quien no debe verlos');
    console.log('Acceso a la base comprobado.');
  } finally {
    await pool.end();
  }
}
