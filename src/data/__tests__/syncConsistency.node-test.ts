// Comprueba que las Sync Streams, el esquema local, la publicación y las RLS hablan de las
// mismas tablas y de la misma regla de pertenencia. Es una verificación estructural (texto);
// el aislamiento real entre usuarios se mide con los clientes headless (docs/RESULTS.md).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { AppSchema } from '../schema';

const root = join(__dirname, '..', '..', '..');
const yaml = readFileSync(join(root, 'powersync', 'sync-streams.yaml'), 'utf8');
const migrationsDir = join(root, 'supabase', 'migrations');
const sql = readdirSync(migrationsDir)
  .sort()
  .map((f) => readFileSync(join(migrationsDir, f), 'utf8'))
  .join('\n');

const schemaTables = (AppSchema.toJSON() as { tables: { name: string }[] }).tables
  .map((t) => t.name)
  .sort();
const streamQueries = [...yaml.matchAll(/FROM (\w+)/g)].map((m) => m[1]!);
const streamTables = [...new Set(streamQueries)].sort();
const HOUSEHOLD_SCOPED = ['households', 'household_members', 'lists', 'items'];

describe('consistencia sync ↔ esquema ↔ RLS', () => {
  it('las tablas del esquema local son exactamente las que sincronizan las streams', () => {
    assert.deepEqual(streamTables, schemaTables);
  });

  it('la publicación de Postgres replica las mismas tablas', () => {
    const m = /create publication powersync for table([^;]+);/i.exec(sql);
    assert.ok(m, 'falta la publicación powersync');
    const tables = [...m[1]!.matchAll(/public\.(\w+)/g)].map((x) => x[1]!).sort();
    assert.deepEqual(tables, schemaTables);
  });

  it('el CTE de pertenencia usa household_members y auth.user_id()', () => {
    assert.match(
      yaml,
      /my_households: SELECT household_id FROM household_members WHERE user_id = auth\.user_id\(\)/,
    );
  });

  for (const table of HOUSEHOLD_SCOPED) {
    it(`${table}: la stream filtra por hogares del usuario y existe una RLS de lectura por membresía`, () => {
      const col = table === 'households' ? 'id' : 'household_id';
      assert.match(yaml, new RegExp(`FROM ${table} WHERE ${col} IN my_households`));
      const policy = new RegExp(
        `create policy \\w+ on public\\.${table}\\s+for select to authenticated\\s+using \\(public\\.is_household_member\\(${col}\\)\\)`,
        'i',
      );
      assert.match(sql, policy);
    });
  }

  it('la función de pertenencia de RLS usa household_members y auth.uid()', () => {
    const m = /function public\.is_household_member[\s\S]*?\$\$;/.exec(sql);
    assert.ok(m);
    assert.match(m[0], /from public\.household_members/);
    assert.match(m[0], /user_id = \(select auth\.uid\(\)\)/);
  });

  it('las tablas que el cliente puede subir tienen RLS de escritura para miembros', () => {
    for (const table of ['lists', 'items']) {
      assert.match(
        sql,
        new RegExp(`create policy \\w+ on public\\.${table}\\s+for update to authenticated`, 'i'),
      );
    }
  });
});
