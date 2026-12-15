// Lógica pura del envío de avisos (sin Deno ni red): se prueba con `npm run test:data`.
// La Edge Function (send-notifications/index.ts) solo conecta esto con Postgres y Expo.

/** Un renglón de `claim_notifications()`: un aviso para un token. */
export type ClaimRow = {
  kind: 'items_added' | 'store_trip' | 'comment';
  household_id: string;
  household_name: string;
  actor_id: string;
  actor_name: string;
  store_id: string | null;
  store_name: string | null;
  store_pending: number;
  /** Solo en comentarios: el artículo del hilo. */
  item_id: string | null;
  item_name: string | null;
  item_names: string[];
  item_count: number;
  comment_count: number;
  comment_preview: string | null;
  recipient_id: string;
  token: string;
  event_ids: number[];
};

export type PushMessage = {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  channelId: 'default';
  priority: 'high';
  sound: 'default';
  /** Segundos que Expo guarda el mensaje si el teléfono está apagado. */
  ttl: number;
};

/** Mensaje y los eventos de la bandeja que lo originaron (para devolverlos si falla). */
export type PlannedMessage = { message: PushMessage; eventIds: number[] };

const MAX_NAME = 40;
const ONE_DAY = 24 * 60 * 60;

function clean(text: string, max = MAX_NAME): string {
  const single = text.replace(/\s+/g, ' ').trim();
  return single.length > max ? `${single.slice(0, max - 1)}…` : single;
}

/** "Leche", "Leche y Huevo", "Leche, Huevo y Pan", "Leche, Huevo, Pan y 2 más". */
export function listNames(names: readonly string[], total: number): string {
  const shown = names.map((n) => clean(n));
  const rest = total - shown.length;
  if (rest > 0) return `${shown.join(', ')} y ${rest} más`;
  if (shown.length <= 1) return shown.join('');
  return `${shown.slice(0, -1).join(', ')} y ${shown[shown.length - 1]}`;
}

export function composeMessage(row: ClaimRow): PushMessage {
  const actor = clean(row.actor_name, 30);
  const household = clean(row.household_name, 40);
  const data: Record<string, string> = { type: row.kind, householdId: row.household_id };
  let body: string;
  if (row.kind === 'items_added') {
    body = `${actor} agregó ${listNames(row.item_names, row.item_count)}`;
  } else if (row.kind === 'store_trip') {
    const store = clean(row.store_name ?? 'la tienda');
    if (row.store_id) data.storeId = row.store_id;
    body =
      row.store_pending > 0
        ? `${actor} va a ${store}. Hay ${row.store_pending} ${
            row.store_pending === 1 ? 'pendiente' : 'pendientes'
          } ahí. ¿Falta algo más?`
        : `${actor} va a ${store}. ¿Quieres encargarle algo?`;
  } else {
    const item = clean(row.item_name ?? 'un artículo');
    const preview = clean(row.comment_preview ?? '', 90);
    if (row.item_id) data.itemId = row.item_id;
    body =
      row.comment_count > 1
        ? `${actor} comentó ${row.comment_count} veces en ${item}: «${preview}»`
        : `${actor} en ${item}: «${preview}»`;
  }
  return {
    to: row.token,
    title: household,
    body,
    data,
    channelId: 'default',
    priority: 'high',
    sound: 'default',
    // Un aviso de "voy a la tienda" deja de servir pronto; una lista nueva puede esperar más.
    ttl: row.kind === 'store_trip' ? 2 * 60 * 60 : ONE_DAY,
  };
}

export function planMessages(rows: readonly ClaimRow[]): PlannedMessage[] {
  return rows.map((row) => ({ message: composeMessage(row), eventIds: row.event_ids }));
}

/** Expo acepta hasta 100 mensajes por petición. */
export const EXPO_BATCH = 100;

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export type Ticket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message?: string; details?: { error?: string } };

export type Receipt =
  { status: 'ok' } | { status: 'error'; message?: string; details?: { error?: string } };

export type SendOutcome = {
  /** Tickets aceptados: se revisan 15 min después. */
  accepted: { ticketId: string; token: string }[];
  /** Tokens que Expo dice que ya no existen. */
  deadTokens: string[];
  /** Mensajes rechazados por otra causa (se cuentan, no se reintentan). */
  rejected: { token: string; error: string }[];
};

/** Empareja los tickets con los mensajes (misma posición) y los clasifica. */
export function classifyTickets(messages: readonly PushMessage[], tickets: readonly Ticket[]) {
  const out: SendOutcome = { accepted: [], deadTokens: [], rejected: [] };
  messages.forEach((message, i) => {
    const ticket = tickets[i];
    if (!ticket) {
      out.rejected.push({ token: message.to, error: 'sin ticket' });
    } else if (ticket.status === 'ok') {
      out.accepted.push({ ticketId: ticket.id, token: message.to });
    } else if (ticket.details?.error === 'DeviceNotRegistered') {
      out.deadTokens.push(message.to);
    } else {
      out.rejected.push({
        token: message.to,
        error: ticket.details?.error ?? ticket.message ?? 'error',
      });
    }
  });
  return out;
}

export interface DispatchDeps {
  claim(): Promise<ClaimRow[]>;
  release(eventIds: number[]): Promise<void>;
  removeTokens(tokens: string[]): Promise<void>;
  saveTickets(tickets: { ticketId: string; token: string }[]): Promise<void>;
  /** Tickets guardados hace 15 minutos o más. */
  dueReceipts(): Promise<{ ticket_id: string; token: string }[]>;
  deleteReceipts(ticketIds: string[]): Promise<void>;
  /** Manda hasta 100 mensajes. Lanza si Expo no responde (red o 5xx). */
  send(messages: PushMessage[]): Promise<Ticket[]>;
  getReceipts(ticketIds: string[]): Promise<Record<string, Receipt>>;
}

export type DispatchSummary = {
  claimed: number;
  sent: number;
  deadTokens: number;
  rejected: number;
  releasedEvents: number;
  receiptsChecked: number;
};

/**
 * 1) Reparte los avisos vencidos. Si Expo no responde, devuelve a la bandeja los eventos cuyo
 *    aviso no llegó a NADIE (si ya se mandó a algunos destinatarios no se repite el aviso).
 * 2) Revisa los recibos pendientes y elimina los tokens muertos.
 */
export async function runDispatch(deps: DispatchDeps): Promise<DispatchSummary> {
  const summary: DispatchSummary = {
    claimed: 0,
    sent: 0,
    deadTokens: 0,
    rejected: 0,
    releasedEvents: 0,
    receiptsChecked: 0,
  };

  const planned = planMessages(await deps.claim());
  summary.claimed = planned.length;
  // Eventos por grupo: se devuelven solo si ningún destinatario recibió el aviso.
  const delivered = new Map<string, boolean>();
  const groupOf = (eventIds: number[]) => eventIds.join(',');
  for (const p of planned)
    delivered.set(groupOf(p.eventIds), delivered.get(groupOf(p.eventIds)) ?? false);

  for (const batch of chunk(planned, EXPO_BATCH)) {
    let tickets: Ticket[];
    try {
      tickets = await deps.send(batch.map((p) => p.message));
    } catch {
      continue; // sus grupos quedan sin entregar y se devuelven abajo
    }
    const outcome = classifyTickets(
      batch.map((p) => p.message),
      tickets,
    );
    summary.sent += outcome.accepted.length;
    summary.rejected += outcome.rejected.length;
    summary.deadTokens += outcome.deadTokens.length;
    if (outcome.accepted.length > 0) await deps.saveTickets(outcome.accepted);
    if (outcome.deadTokens.length > 0) await deps.removeTokens(outcome.deadTokens);
    const okTokens = new Set(outcome.accepted.map((a) => a.token));
    for (const p of batch) {
      // Un token muerto o un rechazo definitivo cuenta como "procesado": reintentar no lo arregla.
      const processed = okTokens.has(p.message.to) || ticketProcessed(outcome, p.message.to);
      if (processed) delivered.set(groupOf(p.eventIds), true);
    }
  }

  const toRelease = new Set<number>();
  const releasedGroups = [...delivered.entries()].filter(([, ok]) => !ok);
  for (const [group] of releasedGroups) {
    for (const id of group.split(',')) toRelease.add(Number(id));
  }
  if (toRelease.size > 0) {
    await deps.release([...toRelease]);
    summary.releasedEvents = toRelease.size;
  }

  const due = await deps.dueReceipts();
  for (const ids of chunk(
    due.map((d) => d.ticket_id),
    1000,
  )) {
    const receipts = await deps.getReceipts(ids);
    const tokenOf = new Map(due.map((d) => [d.ticket_id, d.token]));
    const dead: string[] = [];
    const done: string[] = [];
    for (const id of ids) {
      const receipt = receipts[id];
      if (!receipt) continue; // todavía no está listo; se vuelve a pedir en la siguiente vuelta
      done.push(id);
      if (receipt.status === 'error' && receipt.details?.error === 'DeviceNotRegistered') {
        dead.push(tokenOf.get(id)!);
      }
    }
    if (dead.length > 0) await deps.removeTokens([...new Set(dead)]);
    if (done.length > 0) await deps.deleteReceipts(done);
    summary.receiptsChecked += done.length;
    summary.deadTokens += new Set(dead).size;
  }
  return summary;
}

function ticketProcessed(outcome: SendOutcome, token: string): boolean {
  return outcome.deadTokens.includes(token) || outcome.rejected.some((r) => r.token === token);
}
