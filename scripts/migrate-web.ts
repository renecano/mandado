import { join } from 'node:path';

import { Pool } from 'pg';

import { fromPool } from '../server/db';
import { migrate } from '../server/migrate';
import { readMigrations } from '../server/migrationFiles';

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
}
