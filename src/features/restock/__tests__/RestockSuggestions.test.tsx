import { fireEvent, render, screen } from '@testing-library/react-native';

import { addItem } from '@/data/itemsRepo';
import { dismissSuggestion } from '@/data/restockRepo';
import { localDate } from '@/features/stores/model';

import { RestockSuggestions } from '../components/RestockSuggestions';
import { dayNumber } from '../suggest';

const HOUSE = '11111111-1111-4111-8111-111111111111';
const iso = (daysAgo: number) => {
  const d = new Date(`${localDate()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
};

let mockPurchases: Record<string, unknown>[] = [];
let mockPending: Record<string, unknown>[] = [];
let mockDismissals: Record<string, unknown>[] = [];

jest.mock('@powersync/react', () => ({
  usePowerSync: () => ({}),
  useQuery: (sql: string) => ({
    data: /FROM purchases/.test(sql)
      ? mockPurchases
      : /status = 'pending'/.test(sql)
        ? mockPending
        : /FROM restock_dismissals/.test(sql)
          ? mockDismissals
          : /FROM stores/.test(sql)
            ? [
                {
                  id: 's1',
                  name: 'Costco',
                  household_id: null,
                  slug: 'costco',
                  kind: 'club',
                  deleted_at: null,
                },
              ]
            : [{ name: 'Leche', category: 'lacteos_huevo' }],
  }),
}));
jest.mock('@/data/itemsRepo', () => ({ addItem: jest.fn(async () => 'i1') }));
jest.mock('@/data/restockRepo', () => ({
  ...jest.requireActual<typeof import('@/data/restockRepo')>('@/data/restockRepo'),
  dismissSuggestion: jest.fn(async () => undefined),
}));

const purchase = (key: string, name: string, daysAgo: number, price: number | null = null) => ({
  item_key: key,
  item_name: name,
  purchased_on: iso(daysAgo),
  store_id: price === null ? null : 's1',
  unit_price: price,
});

beforeEach(() => {
  jest.clearAllMocks();
  // Leche cada 7 días; la última compra fue hace 8 días: toca.
  mockPurchases = [
    purchase('leche', 'Leche', 22),
    purchase('leche', 'Leche', 15),
    purchase('leche', 'Leche', 8, 27.5),
  ];
  mockPending = [];
  mockDismissals = [];
});

const renderIt = () => render(<RestockSuggestions householdId={HOUSE} listId="L1" userId="u1" />);

describe('RestockSuggestions', () => {
  it('sugiere lo que toca, con tienda y precio de la última vez', async () => {
    await renderIt();
    expect(screen.getByText(/^Leche: /)).toBeTruthy();
    expect(screen.getByText('Última vez en Costco a $27.50')).toBeTruthy();
  });

  it('Agregar pone el producto en la lista', async () => {
    await renderIt();
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar Leche a la lista' }));
    expect(addItem).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ listId: 'L1', householdId: HOUSE, userId: 'u1', name: 'Leche' }),
    );
  });

  it('Descartar guarda el descarte con el día de hoy', async () => {
    await renderIt();
    await fireEvent.press(screen.getByRole('button', { name: 'Descartar la sugerencia de Leche' }));
    expect(dismissSuggestion).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        householdId: HOUSE,
        itemKey: 'leche',
        itemName: 'Leche',
        day: localDate(),
      }),
    );
  });

  it('un descarte reciente la oculta (y se usa el mismo día de los datos)', async () => {
    mockDismissals = [{ item_key: 'leche', dismissed_on: iso(1) }];
    await renderIt();
    expect(screen.queryByText(/^Leche: /)).toBeNull();
    expect(dayNumber(iso(1))).toBeLessThan(dayNumber(localDate()));
  });

  it('si ya está pendiente en la lista no se sugiere', async () => {
    mockPending = [{ name: 'leche' }];
    await renderIt();
    expect(screen.queryByText(/^Leche: /)).toBeNull();
  });

  it('sin nada que sugerir no ocupa espacio', async () => {
    mockPurchases = [];
    await renderIt();
    expect(screen.queryByText('Se te está acabando')).toBeNull();
  });

  it('con una sola compra avisa que es una estimación por categoría', async () => {
    mockPurchases = [purchase('leche', 'Leche', 7)];
    await renderIt();
    expect(screen.getByText(/lo típico de la categoría/)).toBeTruthy();
  });

  it('con más de 3 sugerencias muestra 3 y deja ver el resto', async () => {
    // Sin categoría conocida (prior de 21 días), pero con 5 intervalos de 7 días el historial manda.
    mockPurchases = ['a', 'b', 'c', 'd', 'e'].flatMap((k) =>
      [44, 37, 30, 23, 16, 9].map((ago) => purchase(k, k.toUpperCase(), ago)),
    );
    await renderIt();
    expect(screen.getAllByText(/^[A-E]: /)).toHaveLength(3);
    await fireEvent.press(screen.getByRole('button', { name: 'Ver 2 más' }));
    expect(screen.getAllByText(/^[A-E]: /)).toHaveLength(5);
  });
});
