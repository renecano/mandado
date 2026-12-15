import { hrefForNotification } from '../routing';

const HOUSE = '11111111-1111-4111-8111-111111111111';
const STORE = '22222222-2222-4222-8222-222222222222';
const LIST = '33333333-3333-4333-8333-333333333333';

const db = (list: { id: string } | null) => ({ getOptional: jest.fn(async () => list) }) as never;

describe('hrefForNotification', () => {
  it('"voy a" abre la vista de esa tienda', async () => {
    expect(
      await hrefForNotification(db(null), {
        type: 'store_trip',
        householdId: HOUSE,
        storeId: STORE,
      }),
    ).toEqual({
      pathname: '/shop/[householdId]/[storeId]',
      params: { householdId: HOUSE, storeId: STORE },
    });
  });

  it('un comentario abre el hilo del artículo', async () => {
    const ITEM = '44444444-4444-4444-8444-444444444444';
    expect(
      await hrefForNotification(db(null), { type: 'comment', householdId: HOUSE, itemId: ITEM }),
    ).toEqual({ pathname: '/comments/[itemId]', params: { itemId: ITEM } });
  });

  it('un comentario con id de artículo inválido cae a la lista del hogar', async () => {
    expect(
      await hrefForNotification(db({ id: LIST }), {
        type: 'comment',
        householdId: HOUSE,
        itemId: '../x',
      }),
    ).toEqual({ pathname: '/list/[id]', params: { id: LIST } });
  });

  it('artículos nuevos abre la primera lista del hogar', async () => {
    expect(
      await hrefForNotification(db({ id: LIST }), { type: 'items_added', householdId: HOUSE }),
    ).toEqual({ pathname: '/list/[id]', params: { id: LIST } });
  });

  it('si el hogar todavía no tiene lista en este teléfono, abre el hogar', async () => {
    expect(
      await hrefForNotification(db(null), { type: 'items_added', householdId: HOUSE }),
    ).toEqual({ pathname: '/household/[id]', params: { id: HOUSE } });
  });

  it.each([
    ['sin datos', undefined],
    ['texto', 'hola'],
    ['sin hogar', { type: 'items_added' }],
    ['hogar que no es uuid', { type: 'items_added', householdId: '../../profile' }],
  ])('no navega con datos inválidos: %s', async (_name, data) => {
    expect(await hrefForNotification(db(null), data)).toBeNull();
  });

  it('una tienda con id raro no arma ruta de tienda', async () => {
    const href = await hrefForNotification(db(null), {
      type: 'store_trip',
      householdId: HOUSE,
      storeId: 'x/../y',
    });
    expect(href).toEqual({ pathname: '/household/[id]', params: { id: HOUSE } });
  });
});
