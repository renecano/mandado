/**
 * Arma la demo web en `dist-demo/` (ADR 0012):
 *   /            la página con los dos teléfonos y el servidor en memoria
 *   /app/        la app exportada para web
 *   /powersync/  el worker de SQLite que publica PowerSync
 * Uso: npm run demo:build
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { build } from 'esbuild';

import { DEMO_ORIGIN } from '../demo/server/protocol';

const root = join(__dirname, '..');
const out = join(root, 'dist-demo');
const PGLITE = join(root, 'node_modules/@electric-sql/pglite/dist');

async function main() {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'demo'), { recursive: true });

  const app = spawnSync(
    'npx',
    ['expo', 'export', '--platform', 'web', '--output-dir', join(out, 'app')],
    {
      cwd: root,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: { ...process.env, DEMO_WEB: '1', EXPO_PUBLIC_POWERSYNC_URL: DEMO_ORIGIN },
    },
  );
  if (app.status !== 0) throw new Error('falló expo export');

  const worker = dirname(require.resolve('@powersync/web/bundled_worker'));
  cpSync(worker, join(out, 'powersync'), {
    recursive: true,
    filter: (file) => !file.endsWith('.map'),
  });

  await build({
    entryPoints: [join(root, 'demo/shell/shell.ts')],
    outfile: join(out, 'demo/shell.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    // PGlite solo usa estos módulos cuando corre en Node.
    plugins: [
      {
        name: 'sin-node',
        setup(b) {
          const filter = /^(node:.*|fs|fs\/promises|path|module|url|crypto|ws)$/;
          b.onResolve({ filter }, ({ path }) => ({ path, namespace: 'sin-node' }));
          b.onLoad({ filter: /.*/, namespace: 'sin-node' }, () => ({
            contents: 'module.exports = {}',
          }));
        },
      },
    ],
  });
  // PGlite busca estos archivos junto al script (y pgcrypto, un nivel arriba).
  for (const file of ['pglite.wasm', 'pglite.data', 'initdb.wasm']) {
    cpSync(join(PGLITE, file), join(out, 'demo', file));
  }
  cpSync(join(PGLITE, 'pgcrypto.tar.gz'), join(out, 'pgcrypto.tar.gz'));

  const migrations = join(root, 'supabase/migrations');
  const sql = readdirSync(migrations)
    .sort()
    .map((file) => readFileSync(join(migrations, file), 'utf8'));
  writeFileSync(join(out, 'demo/migrations.json'), JSON.stringify(sql));

  cpSync(join(root, 'demo/shell/index.html'), join(out, 'index.html'));
  cpSync(join(root, 'demo/shell/shell.css'), join(out, 'demo/shell.css'));
  cpSync(join(root, 'assets/icon.png'), join(out, 'icon.png'));
  cpSync(join(root, 'assets/favicon.png'), join(out, 'favicon.png'));
  console.log('Demo lista en dist-demo/');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
