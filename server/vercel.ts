import type { IncomingMessage, ServerResponse } from 'node:http';

import { Pool } from 'pg';

import { createHandler } from './app';
import { fromPool } from './db';

/** Entrada de la función de Vercel. scripts/build-pwa.ts la empaqueta. */
let handler: ReturnType<typeof createHandler> | null = null;

export default function api(req: IncomingMessage, res: ServerResponse): Promise<void> | void {
  const url = process.env.DATABASE_URL;
  if (!url) {
    res.writeHead(503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ message: 'Falta conectar la base de datos (DATABASE_URL)' }));
    return;
  }
  if (!handler) {
    const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 5000 });
    // Neon se duerme y corta conexiones ociosas; sin esto el proceso se caería.
    pool.on('error', (e) => console.warn('[pg]', e.message));
    handler = createHandler(fromPool(pool));
  }
  return handler(req, res);
}
