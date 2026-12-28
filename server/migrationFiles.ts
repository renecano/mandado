import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Migration } from './migrate';

/** Las migraciones del repo, en el orden en que se aplican. */
export function readMigrations(root: string): Migration[] {
  return ['supabase/migrations', 'server/migrations'].flatMap((dir) =>
    readdirSync(join(root, dir))
      .filter((file) => file.endsWith('.sql'))
      .sort()
      .map((file) => ({ name: file, sql: readFileSync(join(root, dir, file), 'utf8') })),
  );
}
