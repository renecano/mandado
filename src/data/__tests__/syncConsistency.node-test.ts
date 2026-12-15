// Comprueba que las Sync Streams, el esquema local, la publicación y las RLS hablan de las
// mismas tablas y de la misma regla de pertenencia. Es una verificación estructural (texto);
// el aislamiento real entre usuarios se mide con los clientes headless (docs/RESULTS.md).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { AppSchema, UPLOADABLE_TABLES } from '../schema';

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
const HOUSEHOLD_SCOPED = [
  'households',
  'household_members',
  'lists',
  'items',
  'item_stores',
  'store_trips',
  'item_comments',
  'activity_log',
  'receipts',
  'receipt_lines',
  'purchases',
  'restock_dismissals',
];

describe('consistencia sync ↔ esquema ↔ RLS', () => {
  it('las tablas del esquema local son exactamente las que sincronizan las streams', () => {
    assert.deepEqual(streamTables, schemaTables);
  });

  it('la publicación de Postgres replica las mismas tablas', () => {
    const m = /create publication powersync for table([^;]+);/i.exec(sql);
    assert.ok(m, 'falta la publicación powersync');
    const added = [...sql.matchAll(/alter publication powersync add table([^;]+);/gi)].map(
      (x) => x[1]!,
    );
    const tables = [m[1]!, ...added]
      .flatMap((list) => [...list.matchAll(/public\.(\w+)/g)].map((x) => x[1]!))
      .sort();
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

  it('stores: la stream del hogar y la del catálogo coinciden con su RLS de lectura', () => {
    assert.match(yaml, /FROM stores WHERE household_id IN my_households/);
    assert.match(yaml, /FROM stores WHERE household_id IS NULL/);
    assert.match(
      sql,
      /create policy stores_select on public\.stores\s+for select to authenticated\s+using \(household_id is null or public\.is_household_member\(household_id\)\)/i,
    );
  });

  it('notification_prefs: se sincroniza solo la fila propia, igual que su RLS', () => {
    assert.match(yaml, /FROM notification_prefs WHERE id = auth\.user_id\(\)/);
    assert.match(
      sql,
      /create policy notification_prefs_select_own on public\.notification_prefs\s+for select to authenticated using \(id = \(select auth\.uid\(\)\)\)/i,
    );
  });

  it('purchases es solo lectura: se escribe con triggers y no se sube', () => {
    assert.ok(!UPLOADABLE_TABLES.includes('purchases' as never));
    assert.match(
      sql,
      /revoke all on public\.purchases from anon, authenticated;\s+grant select on public\.purchases to authenticated;/,
    );
    assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*on public\.purchases/i);
  });

  it('activity_log es solo lectura: no se sube y el cliente no tiene permisos de escritura', () => {
    assert.ok(!UPLOADABLE_TABLES.includes('activity_log' as never));
    assert.match(
      sql,
      /revoke all on public\.activity_log from anon, authenticated;\s+grant select on public\.activity_log to authenticated;/,
    );
    assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*on public\.activity_log/i);
  });

  it('las tablas internas del reparto de avisos no se sincronizan ni se exponen', () => {
    for (const table of ['push_tokens', 'notification_outbox', 'push_receipts']) {
      assert.ok(!schemaTables.includes(table), `${table} no debe estar en el esquema local`);
      assert.doesNotMatch(yaml, new RegExp(`FROM ${table}\\b`));
      assert.match(sql, new RegExp(`revoke all on public\\.${table} from anon, authenticated`));
    }
  });

  it('la función de pertenencia de RLS usa household_members y auth.uid()', () => {
    const m = /function public\.is_household_member[\s\S]*?\$\$;/.exec(sql);
    assert.ok(m);
    assert.match(m[0], /from public\.household_members/);
    assert.match(m[0], /user_id = \(select auth\.uid\(\)\)/);
  });

  it('las tablas que el cliente puede subir tienen RLS de escritura para miembros', () => {
    for (const table of [
      'lists',
      'items',
      'stores',
      'item_stores',
      'store_trips',
      'item_comments',
      'receipts',
    ]) {
      assert.match(
        sql,
        new RegExp(`create policy \\w+ on public\\.${table}\\s+for update to authenticated`, 'i'),
      );
    }
  });

  it('restock_dismissals solo se inserta: sin política ni permiso de update o delete', () => {
    assert.match(
      sql,
      /create policy \w+ on public\.restock_dismissals\s+for insert to authenticated/i,
    );
    assert.doesNotMatch(
      sql,
      /create policy \w+ on public\.restock_dismissals\s+for (update|delete)/i,
    );
    assert.match(sql, /grant select, insert on public\.restock_dismissals to authenticated;/);
  });

  it('receipt_lines solo se inserta: sin política ni permiso de update o delete', () => {
    assert.match(sql, /create policy \w+ on public\.receipt_lines\s+for insert to authenticated/i);
    assert.doesNotMatch(sql, /create policy \w+ on public\.receipt_lines\s+for (update|delete)/i);
    assert.match(sql, /grant select, insert on public\.receipt_lines to authenticated;/);
  });
});
