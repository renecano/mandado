import { activityTime, describeActivity } from '../format';

describe('describeActivity', () => {
  const base = { actor_name: 'Ana', item_name: 'Leche', store_name: null };

  it.each([
    ['item_added', 'Ana agregó Leche'],
    ['item_bought', 'Ana compró Leche'],
    ['item_deleted', 'Ana borró Leche'],
    ['item_restored', 'Ana recuperó Leche'],
    ['comment_added', 'Ana comentó en Leche'],
  ] as const)('%s', (kind, text) => {
    expect(describeActivity({ ...base, kind })).toBe(text);
  });

  it('"va a" usa la tienda y no el artículo', () => {
    expect(
      describeActivity({
        kind: 'store_trip',
        actor_name: 'Beto',
        item_name: null,
        store_name: 'Costco',
      }),
    ).toBe('Beto va a Costco');
  });

  it('un ticket dice de qué tienda, o solo que lo registró', () => {
    expect(
      describeActivity({
        kind: 'receipt_added',
        actor_name: 'Ana',
        item_name: null,
        store_name: 'Costco',
      }),
    ).toBe('Ana registró un ticket de Costco');
    expect(
      describeActivity({
        kind: 'receipt_added',
        actor_name: 'Ana',
        item_name: null,
        store_name: null,
      }),
    ).toBe('Ana registró un ticket');
  });

  it('si la persona eliminó su cuenta dice "Alguien"', () => {
    expect(describeActivity({ ...base, kind: 'item_added', actor_name: null })).toBe(
      'Alguien agregó Leche',
    );
  });

  it('un nombre que falta no rompe la frase', () => {
    expect(describeActivity({ ...base, kind: 'item_bought', item_name: null })).toBe(
      'Ana compró …',
    );
  });
});

describe('activityTime', () => {
  const now = new Date(2026, 11, 15, 12, 0, 0);
  const at = (d: Date) => d.toISOString();

  it('escalas: ahora, minutos, horas', () => {
    expect(activityTime(at(new Date(2026, 11, 15, 11, 59, 30)), now)).toBe('ahora');
    expect(activityTime(at(new Date(2026, 11, 15, 11, 55)), now)).toBe('hace 5 min');
    expect(activityTime(at(new Date(2026, 11, 15, 9, 0)), now)).toBe('hace 3 h');
  });

  it('ayer lleva la hora y antes lleva el día', () => {
    expect(activityTime(at(new Date(2026, 11, 14, 18, 30)), now)).toBe('ayer 18:30');
    expect(activityTime(at(new Date(2026, 11, 7, 10, 0)), now)).toBe('lun 7 dic');
  });

  it('una hora de hace menos de 24 h pero de otro día cuenta como ayer', () => {
    const late = new Date(2026, 11, 15, 1, 0);
    expect(activityTime(at(new Date(2026, 11, 14, 23, 30)), late)).toBe('ayer 23:30');
  });
});
