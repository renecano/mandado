// Edge Function: reparte los avisos push vencidos (docs/adr/0005-avisos-push.md).
//
// La despierta pg_cron cada 30 s (public.dispatch_notifications) con la llave anónima del
// proyecto. Cualquiera con esa llave pública puede invocarla, y no pasa nada: solo reparte lo que
// ya venció y no puede mandar nada que no esté en la bandeja, que solo escriben los triggers.
import { createClient } from 'npm:@supabase/supabase-js@2';

import {
  type ClaimRow,
  type DispatchDeps,
  type PushMessage,
  type Receipt,
  runDispatch,
  type Ticket,
} from '../_shared/push.ts';

const EXPO = 'https://exp.host/--/api/v2/push';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

async function expo<T>(path: string, body: unknown): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  const token = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${EXPO}/${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Expo respondió ${res.status}`);
  const json = (await res.json()) as { data: T; errors?: unknown[] };
  if (!json.data) throw new Error('Expo no devolvió datos');
  return json.data;
}

function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

const deps: DispatchDeps = {
  claim: async () => must(await supabase.rpc('claim_notifications')) as ClaimRow[],
  release: async (eventIds) => {
    must(await supabase.rpc('release_notifications', { p_event_ids: eventIds }));
  },
  removeTokens: async (tokens) => {
    must(await supabase.rpc('remove_push_tokens', { p_tokens: tokens }));
  },
  saveTickets: async (tickets) => {
    must(
      await supabase
        .from('push_receipts')
        .upsert(tickets.map((t) => ({ ticket_id: t.ticketId, token: t.token }))),
    );
  },
  dueReceipts: async () =>
    must(
      await supabase
        .from('push_receipts')
        .select('ticket_id, token')
        .lt('created_at', new Date(Date.now() - 15 * 60_000).toISOString())
        .limit(1000),
    ) as { ticket_id: string; token: string }[],
  deleteReceipts: async (ids) => {
    must(await supabase.from('push_receipts').delete().in('ticket_id', ids));
  },
  send: (messages: PushMessage[]) => expo<Ticket[]>('send', messages),
  getReceipts: (ids) => expo<Record<string, Receipt>>('getReceipts', { ids }),
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
  try {
    const summary = await runDispatch(deps);
    console.log(JSON.stringify({ event: 'dispatch', ...summary }));
    return Response.json(summary);
  } catch (error) {
    console.error(JSON.stringify({ event: 'dispatch_error', message: String(error) }));
    return Response.json({ error: 'dispatch_failed' }, { status: 500 });
  }
});
