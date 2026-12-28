import { act, fireEvent, render, screen } from '@testing-library/react-native';

import {
  addCustomStore,
  DuplicateStoreError,
  linkItemStore,
  setItemStorePrice,
  unlinkItemStore,
} from '@/data/storesRepo';

import { ItemStoresSection } from '../components/ItemStoresSection';
import { localDate, type Store } from '../model';

const ITEM = '9f2c4b1e-5a77-4d1c-8e35-0b6a1d2c3e4f';
const HOUSE = '11111111-1111-4111-8111-111111111111';

const store = (id: string, name: string, household: string | null = null): Store => ({
  id,
  household_id: household,
  slug: null,
  name,
  kind: 'supermercado',
  deleted_at: null,
});

let mockStores: Store[] = [];
let mockLinks: Record<string, unknown>[] = [];

jest.mock('@powersync/react', () => ({
  usePowerSync: () => ({}),
  useQuery: (sql: string) => ({ data: /FROM item_stores/.test(sql) ? mockLinks : mockStores }),
}));
jest.mock('@/features/auth/session', () => ({ useSession: () => ({ userId: 'u1' }) }));
jest.mock('@/data/storesRepo', () => ({
  ...jest.requireActual<typeof import('@/data/storesRepo')>('@/data/storesRepo'),
  linkItemStore: jest.fn(async () => 'x'),
  unlinkItemStore: jest.fn(async () => undefined),
  setItemStorePrice: jest.fn(async () => undefined),
  addCustomStore: jest.fn(),
}));

const link = (storeId: string, name: string, price: number | null, date: string | null) => ({
  id: `link-${storeId}`,
  item_id: ITEM,
  store_id: storeId,
  household_id: HOUSE,
  price,
  price_date: date,
  deleted_at: null,
  store_name: name,
  store_kind: 'club',
});

beforeEach(() => {
  jest.clearAllMocks();
  mockStores = [store('s1', 'Costco'), store('s2', 'Oxxo'), store('s3', 'Tianguis', HOUSE)];
  mockLinks = [];
});

const renderSection = () =>
  render(<ItemStoresSection itemId={ITEM} householdId={HOUSE} unit="kg" />);

describe('ItemStoresSection', () => {
  it('muestra el catálogo y las tiendas propias, con las ligadas marcadas', async () => {
    mockLinks = [link('s1', 'Costco', null, null)];
    await renderSection();
    expect(screen.getByRole('checkbox', { name: 'Quitar Costco de este artículo' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Conseguir en Oxxo' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Conseguir en Tianguis' })).toBeTruthy();
  });

  it('tocar una tienda sin ligar la liga; tocar una ligada la quita', async () => {
    mockLinks = [link('s1', 'Costco', null, null)];
    await renderSection();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Conseguir en Oxxo' }));
    expect(linkItemStore).toHaveBeenCalledWith(expect.anything(), {
      itemId: ITEM,
      storeId: 's2',
      householdId: HOUSE,
    });
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Quitar Costco de este artículo' }));
    expect(unlinkItemStore).toHaveBeenCalledWith(expect.anything(), ITEM, 's1');
  });

  it('el precio escrito con coma decimal se guarda al terminar de editar', async () => {
    mockLinks = [link('s1', 'Costco', null, null)];
    await renderSection();
    const input = screen.getByLabelText('Precio en Costco · Precio por kg');
    await fireEvent.changeText(input, '38,5');
    await fireEvent(input, 'endEditing');
    expect(setItemStorePrice).toHaveBeenCalledWith(expect.anything(), {
      itemId: ITEM,
      storeId: 's1',
      householdId: HOUSE,
      price: 38.5,
    });
  });

  it('el precio se guarda solo poco después de escribirlo, aunque el campo no se suelte', async () => {
    jest.useFakeTimers();
    try {
      mockLinks = [link('s1', 'Costco', null, null)];
      await renderSection();
      await fireEvent.changeText(
        screen.getByLabelText('Precio en Costco · Precio por kg'),
        '38.50',
      );
      expect(setItemStorePrice).not.toHaveBeenCalled();
      await act(async () => {
        jest.advanceTimersByTime(800);
      });
      expect(setItemStorePrice).toHaveBeenCalledTimes(1);
      expect(setItemStorePrice).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ price: 38.5 }),
      );
      // Soltar el campo después no repite la escritura.
      await fireEvent(screen.getByLabelText('Precio en Costco · Precio por kg'), 'endEditing');
      expect(setItemStorePrice).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('si se sale de la pantalla antes del temporizador, el precio se guarda al desmontar', async () => {
    mockLinks = [link('s1', 'Costco', null, null)];
    const view = await renderSection();
    await fireEvent.changeText(screen.getByLabelText('Precio en Costco · Precio por kg'), '41');
    expect(setItemStorePrice).not.toHaveBeenCalled();
    await view.unmount();
    expect(setItemStorePrice).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ price: 41 }),
    );
  });

  it('un precio inválido no se guarda solo', async () => {
    jest.useFakeTimers();
    try {
      mockLinks = [link('s1', 'Costco', null, null)];
      await renderSection();
      await fireEvent.changeText(screen.getByLabelText('Precio en Costco · Precio por kg'), 'abc');
      await act(async () => {
        jest.advanceTimersByTime(2000);
      });
      expect(setItemStorePrice).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('un precio inválido muestra el error y no se guarda', async () => {
    mockLinks = [link('s1', 'Costco', 20, '2026-12-01')];
    await renderSection();
    const input = screen.getByLabelText('Precio en Costco · Precio por kg');
    await fireEvent.changeText(input, 'barato');
    await fireEvent(input, 'endEditing');
    expect(screen.getByText('Escribe un precio válido, por ejemplo 38.50.')).toBeTruthy();
    expect(setItemStorePrice).not.toHaveBeenCalled();
  });

  it('dejar el campo vacío borra el precio; si no había, no hace nada', async () => {
    mockLinks = [link('s1', 'Costco', 20, '2026-12-01'), link('s2', 'Oxxo', null, null)];
    await renderSection();
    const costco = screen.getByLabelText('Precio en Costco · Precio por kg');
    await fireEvent.changeText(costco, '');
    await fireEvent(costco, 'endEditing');
    expect(setItemStorePrice).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        storeId: 's1',
        price: null,
      }),
    );
    jest.mocked(setItemStorePrice).mockClear();
    const oxxo = screen.getByLabelText('Precio en Oxxo · Precio por kg');
    await fireEvent(oxxo, 'endEditing');
    expect(setItemStorePrice).not.toHaveBeenCalled();
  });

  it('no vuelve a guardar si el precio no cambió', async () => {
    mockLinks = [link('s1', 'Costco', 20, '2026-12-01')];
    await renderSection();
    await fireEvent(screen.getByLabelText('Precio en Costco · Precio por kg'), 'endEditing');
    expect(setItemStorePrice).not.toHaveBeenCalled();
  });

  it('dice cuándo se vio el precio y avisa si es viejo', async () => {
    mockLinks = [link('s1', 'Costco', 20, localDate()), link('s2', 'Oxxo', 15, '2020-06-01')];
    await renderSection();
    expect(screen.getByText('$20.00 · Visto hoy')).toBeTruthy();
    expect(
      screen.getByText('$15.00 · Visto hace más de un año: puede haber cambiado'),
    ).toBeTruthy();
  });

  it('crear una tienda propia la liga al artículo; un nombre repetido muestra el error', async () => {
    await renderSection();
    await fireEvent.press(screen.getByRole('button', { name: 'Otra tienda…' }));
    jest.mocked(addCustomStore).mockResolvedValueOnce('nueva');
    await fireEvent.changeText(screen.getByLabelText('Nombre de la tienda'), 'Doña Mary');
    await fireEvent.press(screen.getByRole('button', { name: 'Crear tienda' }));
    expect(addCustomStore).toHaveBeenCalledWith(expect.anything(), {
      householdId: HOUSE,
      userId: 'u1',
      name: 'Doña Mary',
      kind: 'tienda',
    });
    expect(linkItemStore).toHaveBeenCalledWith(expect.anything(), {
      itemId: ITEM,
      storeId: 'nueva',
      householdId: HOUSE,
    });
  });

  it('un nombre repetido no crea nada y lo explica', async () => {
    await renderSection();
    await fireEvent.press(screen.getByRole('button', { name: 'Otra tienda…' }));
    jest
      .mocked(addCustomStore)
      .mockRejectedValueOnce(new DuplicateStoreError(store('s1', 'Costco')));
    await fireEvent.changeText(screen.getByLabelText('Nombre de la tienda'), 'costco');
    await fireEvent.press(screen.getByRole('button', { name: 'Crear tienda' }));
    expect(screen.getByText('Ya existe Costco.')).toBeTruthy();
    expect(linkItemStore).not.toHaveBeenCalled();
  });
});
