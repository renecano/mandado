/** Sirve la app web ya compilada con su servidor, como lo haría Vercel. Necesita DATABASE_URL. */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

import api from '../server/vercel';
import { migrateFromEnv } from './migrate-web';

const site = join(__dirname, '../pwa/.vercel/output/static');
const PORT = Number(process.env.PORT ?? 4174);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
  if (/^\/(auth\/v1|rest\/v1|sync)\/|^\/write-checkpoint2\.json$/.test(path)) {
    void api(req, res);
    return;
  }
  let file = join(site, path);
  if (!file.startsWith(site) || !existsSync(file) || statSync(file).isDirectory()) {
    if (/^\/(_expo|powersync|ocr|assets)\//.test(path)) return void res.writeHead(404).end();
    file = join(site, 'index.html');
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});

migrateFromEnv().then(
  () => server.listen(PORT, () => console.log(`http://localhost:${PORT}`)),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
