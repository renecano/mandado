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
