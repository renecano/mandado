import { BOOTSTRAP_SQL, withoutMissingExtensions } from './bootstrap';
import type { Db } from './db';

export type Migration = { name: string; sql: string };

/**
 * Pone la base al día: lo que Supabase daría hecho, las migraciones de `supabase/migrations` y las
 * de `server/migrations`. Todo o nada, y dos despliegues a la vez no se pisan. Devuelve lo aplicado.
 */
export function migrate(db: Db, migrations: readonly Migration[]): Promise<string[]> {
  return db.transaction(async (tx) => {
    await tx.exec(`select pg_advisory_xact_lock(727001);
      create schema if not exists mandado_migrations;
      create table if not exists mandado_migrations.applied (
        name text primary key, at timestamptz not null default now())`);
    const { rows } = await tx.query<{ name: string }>(
      'select name from mandado_migrations.applied',
    );
    const done = new Set(rows.map((r) => r.name));
    const applied: string[] = [];
    for (const { name, sql } of [{ name: 'bootstrap', sql: BOOTSTRAP_SQL }, ...migrations]) {
      if (done.has(name)) continue;
      await tx.exec(withoutMissingExtensions(sql));
      await tx.query('insert into mandado_migrations.applied (name) values ($1)', [name]);
      applied.push(name);
    }
    return applied;
  });
}
