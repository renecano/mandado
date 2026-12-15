import { isFatalWriteError, planWrite } from '../upload';

const entry = (
  op: 'PUT' | 'PATCH' | 'DELETE',
  table: string,
  opData?: Record<string, unknown>,
) => ({
  op: op as never,
  table,
  id: 'row-1',
  opData: opData as never,
});

describe('planWrite · Fase 2', () => {
  it('item_stores: el PUT se mezcla (ids deterministas) y solo lleva columnas escribibles', () => {
    const w = planWrite(
      entry('PUT', 'item_stores', {
        item_id: 'i',
        store_id: 's',
        household_id: 'h',
        price: 38.5,
        price_date: '2026-12-10',
        price_by: 'forjado',
        created_at: 'x',
      }),
    );
    expect(w).toEqual({
      kind: 'insert',
      table: 'item_stores',
      merge: true,
      row: {
        id: 'row-1',
        item_id: 'i',
        store_id: 's',
        household_id: 'h',
        price: 38.5,
        price_date: '2026-12-10',
      },
    });
  });

  it('item_stores: el PATCH del precio solo sube precio, fecha y borrado', () => {
    const w = planWrite(
      entry('PATCH', 'item_stores', { price: 41, price_date: '2026-12-15', store_id: 'otra' }),
    );
    expect(w).toEqual({
      kind: 'update',
      table: 'item_stores',
      id: 'row-1',
      patch: { price: 41, price_date: '2026-12-15' },
    });
  });

  it('stores: no se sube created_by (lo pone el servidor)', () => {
    const w = planWrite(
      entry('PUT', 'stores', {
        household_id: 'h',
        name: 'Tianguis',
        kind: 'mercado',
        created_by: 'otro',
        slug: 'costco',
      }),
    );
    expect(w).toEqual({
      kind: 'insert',
      table: 'stores',
      row: { id: 'row-1', household_id: 'h', name: 'Tianguis', kind: 'mercado' },
    });
  });

  it('store_trips: no se sube user_id y solo se puede terminar el viaje', () => {
    expect(
      planWrite(entry('PUT', 'store_trips', { household_id: 'h', store_id: 's', user_id: 'x' })),
    ).toEqual({
      kind: 'insert',
      table: 'store_trips',
      row: { id: 'row-1', household_id: 'h', store_id: 's' },
    });
    expect(planWrite(entry('PATCH', 'store_trips', { ended_at: 't', store_id: 'otra' }))).toEqual({
      kind: 'update',
      table: 'store_trips',
      id: 'row-1',
      patch: { ended_at: 't' },
    });
  });

  it('notification_prefs: los 0/1 de SQLite viajan como boolean', () => {
    expect(
      planWrite(
        entry('PUT', 'notification_prefs', { items_added: 0, store_trips: 1, comments: 1 }),
      ),
    ).toEqual({
      kind: 'insert',
      table: 'notification_prefs',
      row: { id: 'row-1', items_added: false, store_trips: true, comments: true },
    });
    expect(planWrite(entry('PATCH', 'notification_prefs', { store_trips: 0 }))).toEqual({
      kind: 'update',
      table: 'notification_prefs',
      id: 'row-1',
      patch: { store_trips: false },
    });
  });

  it('item_comments: se sube el texto sin autor (lo pone el servidor) y solo se puede borrar', () => {
    expect(
      planWrite(
        entry('PUT', 'item_comments', {
          item_id: 'i',
          household_id: 'h',
          body: 'hola',
          author_id: 'otro',
          created_at: 'x',
        }),
      ),
    ).toEqual({
      kind: 'insert',
      table: 'item_comments',
      row: { id: 'row-1', item_id: 'i', household_id: 'h', body: 'hola' },
    });
    expect(
      planWrite(entry('PATCH', 'item_comments', { deleted_at: 't', body: 'editado' })),
    ).toEqual({
      kind: 'update',
      table: 'item_comments',
      id: 'row-1',
      patch: { deleted_at: 't' },
    });
    expect(planWrite(entry('PATCH', 'item_comments', { body: 'editado' }))).toBeNull();
  });

  it('receipts y receipt_lines: suben solo las columnas permitidas (sin autor ni fechas del cliente)', () => {
    expect(
      planWrite(
        entry('PUT', 'receipts', {
          household_id: 'h',
          store_id: 's',
          store_text: null,
          purchased_on: '2026-12-14',
          total: 79.5,
          source: 'scan',
          created_by: 'otro',
          created_at: 'x',
        }),
      ),
    ).toEqual({
      kind: 'insert',
      table: 'receipts',
      row: {
        id: 'row-1',
        household_id: 'h',
        store_id: 's',
        store_text: null,
        purchased_on: '2026-12-14',
        total: 79.5,
        source: 'scan',
      },
    });
    expect(
      planWrite(
        entry('PUT', 'receipt_lines', {
          receipt_id: 'r',
          household_id: 'h',
          position: 0,
          description: 'Leche',
          quantity: 1,
          line_total: 27.5,
          created_at: 'x',
        }),
      ),
    ).toMatchObject({ kind: 'insert', table: 'receipt_lines' });
    expect(planWrite(entry('PATCH', 'receipts', { deleted_at: 't', total: 1 }))).toEqual({
      kind: 'update',
      table: 'receipts',
      id: 'row-1',
      patch: { deleted_at: 't' },
    });
    expect(planWrite(entry('PATCH', 'receipt_lines', { line_total: 1 }))).toBeNull();
    expect(planWrite(entry('PATCH', 'receipts', { total: 1 }))).toBeNull();
  });

  it('restock_dismissals: sube solo hogar y nombre (clave, autor y día los pone el servidor); no se edita', () => {
    expect(
      planWrite(
        entry('PUT', 'restock_dismissals', {
          household_id: 'h',
          item_name: 'Leche',
          item_key: 'x',
          dismissed_by: 'otro',
          dismissed_on: '2000-01-01',
        }),
      ),
    ).toEqual({
      kind: 'insert',
      table: 'restock_dismissals',
      row: { id: 'row-1', household_id: 'h', item_name: 'Leche' },
    });
    expect(planWrite(entry('PATCH', 'restock_dismissals', { item_name: 'x' }))).toBeNull();
  });

  it('purchases no se sube nunca (la escribe el servidor)', () => {
    expect(planWrite(entry('PUT', 'purchases', { item_key: 'x' }))).toBeNull();
    expect(planWrite(entry('PATCH', 'purchases', { deleted_at: 't' }))).toBeNull();
  });

  it('activity_log no se sube nunca', () => {
    expect(planWrite(entry('PUT', 'activity_log', { kind: 'item_added' }))).toBeNull();
    expect(planWrite(entry('PATCH', 'activity_log', { kind: 'item_added' }))).toBeNull();
  });

  it('el borrado físico no se sube en ninguna tabla nueva', () => {
    for (const table of [
      'stores',
      'item_stores',
      'store_trips',
      'notification_prefs',
      'item_comments',
      'receipts',
      'receipt_lines',
    ]) {
      expect(planWrite(entry('DELETE', table))).toBeNull();
    }
  });
});

describe('planWrite', () => {
  it('PUT de items → insert solo con columnas escribibles', () => {
    const w = planWrite(
      entry('PUT', 'items', {
        list_id: 'l',
        household_id: 'h',
        name: 'Leche',
        quantity: 2,
        status: 'pending',
        added_by: 'u',
        created_at: 'x',
        updated_at: 'y',
        hacker: 'z',
      }),
    );
    expect(w).toEqual({
      kind: 'insert',
      table: 'items',
      row: {
        id: 'row-1',
        list_id: 'l',
        household_id: 'h',
        name: 'Leche',
        quantity: 2,
        status: 'pending',
        added_by: 'u',
      },
    });
  });

  it('PATCH de items descarta updated_at y columnas no editables', () => {
    const w = planWrite(
      entry('PATCH', 'items', { quantity: 3, updated_at: 'x', list_id: 'otra', added_by: 'otro' }),
    );
    expect(w).toEqual({ kind: 'update', table: 'items', id: 'row-1', patch: { quantity: 3 } });
  });

  it('PATCH sin columnas escribibles se descarta', () => {
    expect(planWrite(entry('PATCH', 'items', { updated_at: 'x' }))).toBeNull();
  });

  it('palomear conserva status, bought_by y bought_at', () => {
    const w = planWrite(
      entry('PATCH', 'items', {
        status: 'bought',
        bought_by: 'u',
        bought_at: 't',
        updated_at: 'x',
      }),
    );
    expect(w).toMatchObject({ patch: { status: 'bought', bought_by: 'u', bought_at: 't' } });
  });

  it('tablas de solo lectura y DELETE no se suben', () => {
    expect(planWrite(entry('PUT', 'households', { name: 'x' }))).toBeNull();
    expect(planWrite(entry('PATCH', 'household_members', { role: 'owner' }))).toBeNull();
    expect(planWrite(entry('DELETE', 'items'))).toBeNull();
    expect(planWrite(entry('PUT', 'profiles', { display_name: 'x' }))).toBeNull();
  });

  it('PATCH de perfil solo sube nombre y color', () => {
    const w = planWrite(entry('PATCH', 'profiles', { display_name: 'Ana', created_at: 'x' }));
    expect(w).toEqual({
      kind: 'update',
      table: 'profiles',
      id: 'row-1',
      patch: { display_name: 'Ana' },
    });
  });
});

describe('planWrite · operaciones marcadas', () => {
  const marked = (metadata: string, table = 'items') => ({
    ...entry('PATCH', table, { quantity: 9, updated_at: 'x' }),
    metadata,
  });

  it('una suma se sube como delta e ignora el valor absoluto local', () => {
    expect(planWrite(marked('{"op":"increment","delta":2,"opId":"op-1"}'))).toEqual({
      kind: 'increment',
      table: 'items',
      id: 'row-1',
      delta: 2,
      opId: 'op-1',
    });
  });

  it('deshacer borrado se sube como restore, no como PATCH de deleted_at', () => {
    expect(planWrite(marked('{"op":"restore"}'))).toEqual({
      kind: 'restore',
      table: 'items',
      id: 'row-1',
    });
  });

  it.each([
    ['no es JSON', 'x'],
    ['operación desconocida', '{"op":"otra"}'],
    ['delta no positivo', '{"op":"increment","delta":0,"opId":"a"}'],
    ['sin opId', '{"op":"increment","delta":1}'],
  ])('marca inválida (%s): se descarta, nunca se sube como valor absoluto', (_, metadata) => {
    expect(planWrite(marked(metadata))).toBeNull();
  });

  it('una marca en otra tabla se descarta', () => {
    expect(planWrite(marked('{"op":"increment","delta":1,"opId":"a"}', 'lists'))).toBeNull();
  });
});

describe('isFatalWriteError', () => {
  it.each([
    ['23514', true], // check_violation
    ['23505', true], // unique_violation
    ['42501', true], // insufficient_privilege (RLS)
    ['P0001', true], // regla de negocio
    ['22P02', true], // formato inválido
    ['PGRST301', false], // JWT vencido: reintentar tras refrescar
    ['PGRST202', false], // RPC aún no desplegada: esperar, no perder el cambio
    ['42703', false], // columna aún no migrada
    ['', false],
    [undefined, false],
    ['08006', false], // conexión
  ])('código %p → fatal=%p', (code, expected) => {
    expect(isFatalWriteError({ code })).toBe(expected);
  });

  it('con estado 401 (sin sesión) nada es fatal', () => {
    expect(isFatalWriteError({ code: '42501', status: 401 })).toBe(false);
    expect(isFatalWriteError({ code: '42501', status: 403 })).toBe(true);
  });
});
