import type { IncomingMessage, ServerResponse } from 'node:http';

import { Auth, type AuthReply } from './auth';
import type { Db } from './db';
import { handleRest } from './postgrest';
import { stream, type StreamOptions, writeCheckpoint } from './sync';

const MAX_BODY = 1_000_000;

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new SyntaxError('cuerpo demasiado grande');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

function send(res: ServerResponse, status: number, body: unknown = null): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(body === null ? undefined : JSON.stringify(body));
}

const header = (req: IncomingMessage, name: string): string => {
  const value = req.headers[name];
  return (Array.isArray(value) ? value[0] : value) ?? '';
};

export type AppOptions = Pick<StreamOptions, 'pollMs' | 'maxMs'>;

/** Todo el backend de la app web: Auth, PostgREST y PowerSync, solo lo que la app llama. */
export function createHandler(db: Db, options: AppOptions = {}) {
  const auth = new Auth(db);

  async function handleAuth(req: IncomingMessage, url: URL, ip: string): Promise<AuthReply> {
    const route = url.pathname.slice('/auth/v1/'.length);
    if (route === 'logout') return auth.signOut(await auth.verify(header(req, 'authorization')));
    const body = await readBody(req);
    if (route === 'signup') return auth.signUp(body, ip);
    const grant = url.searchParams.get('grant_type');
    if (route === 'token' && grant === 'password') return auth.signIn(body, ip);
    if (route === 'token' && grant === 'refresh_token') {
      const reply = await auth.refresh(body);
      if (reply.status === 200)
        await auth.housekeeping().catch((e) => console.warn('[limpieza]', e));
      return reply;
    }
    return { status: 404, body: { code: 'not_found', msg: 'no disponible' } };
  }

  async function openStream(
    req: IncomingMessage,
    res: ServerResponse,
    user: { sub: string; exp: number },
  ) {
    const body = (await readBody(req)) as { buckets?: { name: string; after: string }[] };
    const gone = new AbortController();
    res.on('close', () => gone.abort());
    res.writeHead(200, {
      'content-type': 'application/x-ndjson',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    });
    const lines = stream(db, {
      userId: user.sub,
      known: body.buckets ?? [],
      expiresAt: user.exp,
      signal: gone.signal,
      ...options,
    });
    try {
      for await (const line of lines) {
        if (!res.write(`${JSON.stringify(line)}\n`))
          await new Promise<void>((resolve) => {
            res.once('drain', resolve);
            res.once('close', resolve);
          });
      }
      res.end();
    } catch (e) {
      console.error('[sync]', e);
      res.destroy(); // Un corte, no un final limpio: el teléfono reintenta.
    }
  }

  return async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (url.pathname.startsWith('/auth/v1/')) {
        // Vercel fija `x-real-ip`; quien llama no puede inventarlo.
        const ip = header(req, 'x-real-ip') || req.socket.remoteAddress || 'local';
        const reply = await handleAuth(req, url, ip);
        return send(res, reply.status, reply.body);
      }
      const user = await auth.verify(header(req, 'authorization'));
      if (!user) return send(res, 401, { code: 'PGRST301', message: 'sesión vencida o ausente' });

      if (url.pathname === '/sync/stream') return await openStream(req, res, user);
      if (url.pathname === '/write-checkpoint2.json')
        return send(res, 200, {
          data: { write_checkpoint: await writeCheckpoint(db, user.sub) },
        });
      if (url.pathname.startsWith('/rest/v1/')) {
        const { status, body } = await handleRest(db, {
          method: req.method ?? 'GET',
          path: url.pathname.slice('/rest/v1/'.length) + url.search,
          prefer: header(req, 'prefer'),
          body: await readBody(req),
          userId: user.sub,
        });
        return send(res, status, body);
      }
      send(res, 404, { message: 'no existe' });
    } catch (e) {
      if (e instanceof SyntaxError) return send(res, 400, { message: 'petición mal formada' });
      console.error(`[${url.pathname}]`, e);
      // 503: supabase-js y PowerSync lo tratan como falla pasajera y reintentan.
      if (!res.headersSent) send(res, 503, { message: 'el servidor no está disponible' });
      else res.destroy();
    }
  };
}
