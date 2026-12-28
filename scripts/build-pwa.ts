/**
 * Arma la app web en `pwa/.vercel/output` con el formato que Vercel publica tal cual (ADR 0013):
 *   static/                la app exportada, instalable y con copia para abrir sin señal
 *   functions/api.func/    el servidor (server/), en un solo archivo
 * Si hay base de datos configurada, además la pone al día. Uso: npm run pwa:build
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

import { build } from 'esbuild';
import sharp from 'sharp';

import { migrateFromEnv } from './migrate-web';

const root = join(__dirname, '..');
const out = join(root, 'pwa/.vercel/output');
const site = join(out, 'static');
const modules = join(root, 'node_modules');
const LIGHT = '#F1F4F0';
const DARK = '#101512';

const files = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) =>
    statSync(join(dir, f)).isFile(),
  );

function exportApp() {
  const app = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', site], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, PWA: '1', DEMO_WEB: '' },
  });
  if (app.status !== 0) throw new Error('falló expo export');
}

function copyWorkers() {
  cpSync(dirname(require.resolve('@powersync/web/bundled_worker')), join(site, 'powersync'), {
    recursive: true,
    filter: (file) => !file.endsWith('.map'),
  });
  const ocr = join(site, 'ocr');
  mkdirSync(ocr);
  cpSync(join(modules, 'tesseract.js/dist/worker.min.js'), join(ocr, 'worker.min.js'));
  const core = join(modules, 'tesseract.js-core');
  for (const file of readdirSync(core).filter((f) => f.endsWith('lstm.wasm.js')))
    cpSync(join(core, file), join(ocr, file));
  cpSync(
    join(modules, '@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz'),
    join(ocr, 'spa.traineddata.gz'),
  );
}

async function writeShell() {
  const icon = join(root, 'assets/icon.png');
  for (const size of [180, 192, 512])
    await sharp(icon)
      .resize(size, size)
      .flatten({ background: '#1C1B19' })
      .png()
      .toFile(join(site, `icon-${size}.png`));
  const icons = [192, 512].flatMap((size) =>
    ['any', 'maskable'].map((purpose) => ({
      src: `/icon-${size}.png`,
      sizes: `${size}x${size}`,
      type: 'image/png',
      purpose,
    })),
  );
  writeFileSync(
    join(site, 'manifest.webmanifest'),
    JSON.stringify({
      name: 'Mandado',
      short_name: 'Mandado',
      description: 'La lista del súper de la casa',
      lang: 'es-MX',
      start_url: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: LIGHT,
      theme_color: LIGHT,
      icons,
    }),
  );
  const file = join(site, 'index.html');
  const html = readFileSync(file, 'utf8')
    .replace(/<html[^>]*>/, '<html lang="es-MX">')
    .replace(/<meta name="viewport"[^>]*>/, '')
    .replace(/<title>.*?<\/title>/, '')
    .replace(
      '</head>',
      `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Mandado</title>
<meta name="description" content="La lista del súper de la casa">
<meta name="robots" content="noindex">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="${LIGHT}">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${DARK}">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Mandado">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/icon-180.png">
<style>html{background:${LIGHT};-webkit-text-size-adjust:100%}body{overscroll-behavior:none}
@media (prefers-color-scheme:dark){html{background:${DARK}}}</style></head>`,
    );
  writeFileSync(file, html);
}

/** Guarda la app completa en el teléfono, menos el lector de tickets, que se guarda al usarlo. */
function writeServiceWorker() {
  const list = files(site)
    .map((f) => `/${f.split(sep).join('/')}`)
    .filter((f) => !f.startsWith('/ocr/') && !f.endsWith('.map') && f !== '/metadata.json')
    .map((f) => (f === '/index.html' ? '/' : f));
  const hash = createHash('sha256');
  for (const f of list)
    hash.update(f).update(readFileSync(join(site, f === '/' ? 'index.html' : f)));
  const template = readFileSync(join(root, 'pwa/sw.js'), 'utf8');
  writeFileSync(
    join(site, 'sw.js'),
    template
      .replace("'__VERSION__'", JSON.stringify(`app-${hash.digest('hex').slice(0, 12)}`))
      .replace("['__FILES__']", JSON.stringify(list)),
  );
  const size = list.reduce(
    (n, f) => n + statSync(join(site, f === '/' ? 'index.html' : f)).size,
    0,
  );
  console.log(`Para usar sin señal: ${list.length} archivos, ${(size / 1e6).toFixed(1)} MB`);
}

async function writeFunction() {
  const dir = join(out, 'functions/api.func');
  mkdirSync(dir, { recursive: true });
  await build({
    entryPoints: [join(root, 'server/vercel.ts')],
    outfile: join(dir, 'index.js'),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    external: ['pg-native'],
    // El lanzador de Vercel llama a `module.exports`.
    footer: { js: 'module.exports = module.exports.default;' },
  });
  writeFileSync(join(dir, 'package.json'), '{"type":"commonjs"}');
  writeFileSync(
    join(dir, '.vc-config.json'),
    JSON.stringify({
      runtime: 'nodejs24.x',
      handler: 'index.js',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      supportsResponseStreaming: true,
      supportsCancellation: true,
      maxDuration: 300,
    }),
  );
}

function writeRoutes() {
  writeFileSync(
    join(out, 'config.json'),
    JSON.stringify({
      version: 3,
      routes: [
        {
          src: '/(.*)',
          headers: {
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "frame-ancestors 'none'",
            'Referrer-Policy': 'no-referrer',
          },
          continue: true,
        },
        {
          src: '/_expo/static/(.*)',
          headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
          continue: true,
        },
        { src: '/(auth/v1|rest/v1|sync)/(.*)', dest: '/api' },
        { src: '/write-checkpoint2\\.json', dest: '/api' },
        { handle: 'filesystem' },
        // Un archivo que ya no existe es un 404, no la app: así el teléfono no guarda HTML como código.
        { src: '/(_expo|powersync|ocr|assets)/(.*)', status: 404 },
        { src: '/(.*)', dest: '/index.html' },
      ],
    }),
  );
}

async function main() {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(site, { recursive: true });
  exportApp();
  copyWorkers();
  await writeShell();
  writeServiceWorker();
  await writeFunction();
  writeRoutes();
  await migrateFromEnv();
  console.log(`App web lista en ${relative(root, out)}/`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
