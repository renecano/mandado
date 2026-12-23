import { DEMO_ORIGIN, type WireRequest } from '../../demo/server/protocol';

import { bridge, phone } from './bridge';

const realFetch = window.fetch.bind(window);

function headersOf(init: HeadersInit | undefined): Record<string, string> {
  return Object.fromEntries(new Headers(init).entries());
}

async function openStream(request: WireRequest, signal: AbortSignal | null | undefined) {
  const encoder = new TextEncoder();
  let stop: () => void = () => undefined;
  let finished = false;
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      finished = true;
      stop();
    },
  });
  const fail = (error: Error) => {
    if (finished) return;
    finished = true;
    stop();
    controller.error(error);
  };
  stop = await bridge.stream(phone, request, {
    onLine: (line) => {
      if (!finished) controller.enqueue(encoder.encode(line));
    },
    onClose: () => fail(new TypeError('network error')),
  });
  if (signal?.aborted) fail(new DOMException('Aborted', 'AbortError'));
  signal?.addEventListener('abort', () => fail(new DOMException('Aborted', 'AbortError')));
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'application/x-ndjson' },
  });
}

/** Lo que iría a Supabase o a PowerSync se entrega al servidor de la página. Lo demás, a la red. */
async function demoFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  if (!url.startsWith(DEMO_ORIGIN)) return realFetch(input, init);
  const request: WireRequest = {
    url,
    method: (init.method ?? 'GET').toUpperCase(),
    headers: headersOf(init.headers),
    body: typeof init.body === 'string' ? init.body : null,
  };
  if (new URL(url).pathname === '/sync/stream') return openStream(request, init.signal);
  const { status, body } = await bridge.request(phone, request);
  return new Response(body, { status, headers: { 'content-type': 'application/json' } });
}

window.fetch = demoFetch;
