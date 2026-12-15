import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  type ClaimRow,
  chunk,
  classifyTickets,
  composeMessage,
  type DispatchDeps,
  EXPO_BATCH,
  listNames,
  type PushMessage,
  type Receipt,
  runDispatch,
  type Ticket,
} from './push.ts';

const row = (over: Partial<ClaimRow> = {}): ClaimRow => ({
  kind: 'items_added',
  household_id: 'h1',
  household_name: 'Familia Pérez',
  actor_id: 'ana',
  actor_name: 'Ana',
  store_id: null,
  store_name: null,
  store_pending: 0,
  item_id: null,
  item_name: null,
  item_names: ['Leche'],
  item_count: 1,
  comment_count: 0,
  comment_preview: null,
  recipient_id: 'beto',
  token: 'ExponentPushToken[beto]',
  event_ids: [1],
  ...over,
});

describe('listNames', () => {
  it('une los nombres como se dice en voz alta', () => {
    assert.equal(listNames(['Leche'], 1), 'Leche');
    assert.equal(listNames(['Leche', 'Huevo'], 2), 'Leche y Huevo');
    assert.equal(listNames(['Leche', 'Huevo', 'Pan'], 3), 'Leche, Huevo y Pan');
  });

  it('cuenta los que no caben', () => {
    assert.equal(
      listNames(['Leche', 'Huevo', 'Pan', 'Sal', 'Arroz'], 9),
      'Leche, Huevo, Pan, Sal, Arroz y 4 más',
    );
  });

  it('recorta nombres largos y limpia espacios', () => {
    const long = 'x'.repeat(100);
    assert.equal(listNames([`  Leche   entera `], 1), 'Leche entera');
    assert.ok(listNames([long], 1).length <= 40);
  });
});

describe('composeMessage', () => {
  it('un artículo: nombra al artículo, y el título es el hogar', () => {
    const m = composeMessage(row());
    assert.equal(m.title, 'Familia Pérez');
    assert.equal(m.body, 'Ana agregó Leche');
    assert.equal(m.to, 'ExponentPushToken[beto]');
    assert.deepEqual(m.data, { type: 'items_added', householdId: 'h1' });
  });

  it('varios artículos en una sola notificación', () => {
    const m = composeMessage(
      row({ item_names: ['Leche', 'Huevo', 'Pan', 'Sal', 'Arroz'], item_count: 7 }),
    );
    assert.equal(m.body, 'Ana agregó Leche, Huevo, Pan, Sal, Arroz y 2 más');
  });

  it('"voy a": dice a dónde va, cuántos pendientes hay ahí y lleva la tienda en data', () => {
    const m = composeMessage(
      row({
        kind: 'store_trip',
        store_id: 's1',
        store_name: 'Costco',
        store_pending: 4,
        item_names: [],
        item_count: 0,
      }),
    );
    assert.equal(m.body, 'Ana va a Costco. Hay 4 pendientes ahí. ¿Falta algo más?');
    assert.deepEqual(m.data, { type: 'store_trip', householdId: 'h1', storeId: 's1' });
    assert.ok(m.ttl <= 2 * 60 * 60, 'un aviso de "voy a" caduca pronto');
  });

  it('"voy a" sin pendientes invita a encargar algo; con uno usa singular', () => {
    const base = { kind: 'store_trip' as const, store_id: 's1', store_name: 'Oxxo' };
    assert.equal(
      composeMessage(row({ ...base, store_pending: 0 })).body,
      'Ana va a Oxxo. ¿Quieres encargarle algo?',
    );
    assert.equal(
      composeMessage(row({ ...base, store_pending: 1 })).body,
      'Ana va a Oxxo. Hay 1 pendiente ahí. ¿Falta algo más?',
    );
  });

  it('un comentario dice quién, en qué artículo y el comienzo de lo que escribió', () => {
    const m = composeMessage(
      row({
        kind: 'comment',
        item_id: 'i1',
        item_name: 'Leche',
        comment_count: 1,
        comment_preview: '¿Compro la de 6?',
        item_names: [],
        item_count: 0,
      }),
    );
    assert.equal(m.body, 'Ana en Leche: «¿Compro la de 6?»');
    assert.deepEqual(m.data, { type: 'comment', householdId: 'h1', itemId: 'i1' });
  });

  it('varios comentarios seguidos se cuentan en un solo aviso', () => {
    const m = composeMessage(
      row({
        kind: 'comment',
        item_id: 'i1',
        item_name: 'Leche',
        comment_count: 3,
        comment_preview: 'Ya la compré',
      }),
    );
    assert.equal(m.body, 'Ana comentó 3 veces en Leche: «Ya la compré»');
  });

  it('un comentario muy largo se recorta en la vista previa', () => {
    const m = composeMessage(
      row({
        kind: 'comment',
        item_id: 'i1',
        item_name: 'Leche',
        comment_count: 1,
        comment_preview: 'a'.repeat(300),
      }),
    );
    assert.ok(m.body.length < 140);
  });

  it('el mensaje cabe en las reglas de Expo (data pequeña, prioridad alta, canal default)', () => {
    const m = composeMessage(row());
    assert.equal(m.priority, 'high');
    assert.equal(m.channelId, 'default');
    assert.ok(JSON.stringify(m.data).length < 4096);
  });
});

describe('chunk', () => {
  it('parte en lotes del tamaño pedido', () => {
    assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
    assert.deepEqual(chunk([], 2), []);
  });

  it('250 mensajes → 3 peticiones de a lo más 100', () => {
    const sizes = chunk(
      Array.from({ length: 250 }, (_, i) => i),
      EXPO_BATCH,
    ).map((b) => b.length);
    assert.deepEqual(sizes, [100, 100, 50]);
  });
});

describe('classifyTickets', () => {
  const messages = [
    row(),
    row({ token: 'ExponentPushToken[dead]' }),
    row({ token: 'ExponentPushToken[x]' }),
  ].map(composeMessage);

  it('separa aceptados, tokens muertos y rechazos', () => {
    const tickets: Ticket[] = [
      { status: 'ok', id: 't1' },
      { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } },
      { status: 'error', message: 'demasiados', details: { error: 'MessageRateExceeded' } },
    ];
    assert.deepEqual(classifyTickets(messages, tickets), {
      accepted: [{ ticketId: 't1', token: 'ExponentPushToken[beto]' }],
      deadTokens: ['ExponentPushToken[dead]'],
      rejected: [{ token: 'ExponentPushToken[x]', error: 'MessageRateExceeded' }],
    });
  });

  it('un ticket que falta se cuenta como rechazo', () => {
    const out = classifyTickets(messages, [{ status: 'ok', id: 't1' }]);
    assert.equal(out.rejected.length, 2);
  });
});

/** Doble de las dependencias: registra lo que pasó y deja inyectar fallos. */
function fakeDeps(opts: {
  rows?: ClaimRow[];
  send?: (messages: PushMessage[]) => Promise<Ticket[]>;
  due?: { ticket_id: string; token: string }[];
  receipts?: Record<string, Receipt>;
}) {
  const log = {
    sent: [] as PushMessage[][],
    released: [] as number[][],
    removed: [] as string[][],
    saved: [] as { ticketId: string; token: string }[][],
    deleted: [] as string[][],
  };
  const deps: DispatchDeps = {
    claim: async () => opts.rows ?? [],
    release: async (ids) => void log.released.push(ids),
    removeTokens: async (tokens) => void log.removed.push(tokens),
    saveTickets: async (t) => void log.saved.push(t),
    dueReceipts: async () => opts.due ?? [],
    deleteReceipts: async (ids) => void log.deleted.push(ids),
    send:
      opts.send ??
      (async (messages) => {
        log.sent.push(messages);
        return messages.map((_, i) => ({ status: 'ok', id: `t${log.sent.length}-${i}` }) as Ticket);
      }),
    getReceipts: async (ids) =>
      Object.fromEntries(ids.map((id) => [id, opts.receipts?.[id]!]).filter(([, r]) => r)),
  };
  return { deps, log };
}

describe('runDispatch', () => {
  it('sin nada que mandar no llama a Expo', async () => {
    const { deps, log } = fakeDeps({});
    const summary = await runDispatch(deps);
    assert.equal(summary.claimed, 0);
    assert.equal(log.sent.length, 0);
  });

  it('manda un mensaje por token y guarda los tickets para revisarlos después', async () => {
    const { deps, log } = fakeDeps({
      rows: [
        row({ token: 'ExponentPushToken[beto]', recipient_id: 'beto' }),
        row({ token: 'ExponentPushToken[dani]', recipient_id: 'dani' }),
      ],
    });
    const summary = await runDispatch(deps);
    assert.equal(summary.sent, 2);
    assert.equal(log.sent.length, 1);
    assert.equal(log.sent[0]?.length, 2);
    assert.equal(log.saved[0]?.length, 2);
    assert.equal(log.released.length, 0);
  });

  it('manda en lotes de 100', async () => {
    const rows = Array.from({ length: 230 }, (_, i) =>
      row({ token: `ExponentPushToken[${i}]`, event_ids: [i] }),
    );
    const { deps, log } = fakeDeps({ rows });
    await runDispatch(deps);
    assert.deepEqual(
      log.sent.map((b) => b.length),
      [100, 100, 30],
    );
  });

  it('elimina de inmediato los tokens que Expo marca como DeviceNotRegistered', async () => {
    const { deps, log } = fakeDeps({
      rows: [row({ token: 'ExponentPushToken[dead]' })],
      send: async () => [{ status: 'error', details: { error: 'DeviceNotRegistered' } }],
    });
    const summary = await runDispatch(deps);
    assert.deepEqual(log.removed, [['ExponentPushToken[dead]']]);
    assert.equal(summary.deadTokens, 1);
    assert.equal(log.released.length, 0, 'un token muerto no se reintenta');
  });

  it('si Expo no responde, los eventos vuelven a la bandeja', async () => {
    const { deps, log } = fakeDeps({
      rows: [row({ event_ids: [4, 5, 6] })],
      send: async () => {
        throw new Error('503');
      },
    });
    const summary = await runDispatch(deps);
    assert.deepEqual(log.released, [[4, 5, 6]]);
    assert.equal(summary.releasedEvents, 3);
    assert.equal(summary.sent, 0);
  });

  it('si el aviso ya llegó a alguien, un fallo posterior no lo repite a todos', async () => {
    const rows = [
      ...Array.from({ length: 100 }, (_, i) =>
        row({ token: `ExponentPushToken[a${i}]`, event_ids: [7] }),
      ),
      row({ token: 'ExponentPushToken[tarde]', event_ids: [7] }),
    ];
    let calls = 0;
    const { deps, log } = fakeDeps({
      rows,
      send: async (messages) => {
        calls += 1;
        if (calls === 2) throw new Error('timeout');
        return messages.map((_, i) => ({ status: 'ok', id: `t${i}` }) as Ticket);
      },
    });
    await runDispatch(deps);
    assert.equal(log.released.length, 0);
  });

  it('un grupo que no llegó a nadie se devuelve aunque otro grupo sí haya salido', async () => {
    let calls = 0;
    const { deps, log } = fakeDeps({
      rows: [
        ...Array.from({ length: 100 }, (_, i) =>
          row({ token: `ExponentPushToken[a${i}]`, event_ids: [1] }),
        ),
        row({ token: 'ExponentPushToken[b]', event_ids: [2] }),
      ],
      send: async (messages) => {
        calls += 1;
        if (calls === 2) throw new Error('timeout');
        return messages.map((_, i) => ({ status: 'ok', id: `t${i}` }) as Ticket);
      },
    });
    await runDispatch(deps);
    // El lote 1 lleva el grupo de los eventos [1]; el lote 2 (solo el grupo [2]) falla.
    assert.deepEqual(log.released, [[2]]);
  });
});

describe('runDispatch · recibos', () => {
  it('elimina el token de un recibo con DeviceNotRegistered y borra los recibos revisados', async () => {
    const { deps, log } = fakeDeps({
      due: [
        { ticket_id: 'a', token: 'ExponentPushToken[viva]' },
        { ticket_id: 'b', token: 'ExponentPushToken[muerta]' },
        { ticket_id: 'c', token: 'ExponentPushToken[pendiente]' },
      ],
      receipts: {
        a: { status: 'ok' },
        b: { status: 'error', details: { error: 'DeviceNotRegistered' } },
      },
    });
    const summary = await runDispatch(deps);
    assert.deepEqual(log.removed, [['ExponentPushToken[muerta]']]);
    assert.deepEqual(log.deleted, [['a', 'b']]);
    assert.equal(summary.receiptsChecked, 2);
  });

  it('un recibo que todavía no está listo se queda para la siguiente vuelta', async () => {
    const { deps, log } = fakeDeps({ due: [{ ticket_id: 'c', token: 'ExponentPushToken[x]' }] });
    await runDispatch(deps);
    assert.equal(log.deleted.length, 0);
  });
});
