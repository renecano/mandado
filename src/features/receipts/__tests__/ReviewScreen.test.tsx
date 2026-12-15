import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { saveReceipt } from '@/data/receiptsRepo';

import ReviewTicketScreen from '../../../app/(app)/tickets/[householdId]/review';
import { clearDraft, setDraft } from '../draft';

const HOUSE = '11111111-1111-4111-8111-111111111111';

let mockStores: Record<string, unknown>[] = [];
let mockPending: Record<string, unknown>[] = [];

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@powersync/react', () => ({
  usePowerSync: () => ({}),
  useQuery: (sql: string) => ({ data: /FROM stores/.test(sql) ? mockStores : mockPending }),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ householdId: '11111111-1111-4111-8111-111111111111' }),
}));
jest.mock('@/lib/navigation', () => ({ goBack: jest.fn() }));
jest.mock('@/features/auth/session', () => ({ useSession: () => ({ userId: 'u1' }) }));
jest.mock('@/data/receiptsRepo', () => ({
  ...jest.requireActual<typeof import('@/data/receiptsRepo')>('@/data/receiptsRepo'),
  saveReceipt: jest.fn(async () => 'r1'),
}));
jest.mock('@/data/storesRepo', () => ({
  ...jest.requireActual<typeof import('@/data/storesRepo')>('@/data/storesRepo'),
  addCustomStore: jest.fn(async () => 'custom-1'),
}));

const goBack = jest.requireMock<{ goBack: jest.Mock }>('@/lib/navigation').goBack;
const save = saveReceipt as unknown as jest.Mock;

const line = (
  key: string,
  description: string,
  priceText: string,
  itemId: string | null = null,
) => ({
  key,
  include: true,
  description,
  priceText,
  quantity: 1,
  raw: description,
  itemId,
  suggestion: null,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockStores = [
    {
      id: 's-costco',
      household_id: null,
      slug: 'costco',
      name: 'Costco',
      kind: 'club',
      deleted_at: null,
    },
    {
      id: 's-oxxo',
      household_id: null,
      slug: 'oxxo',
      name: 'Oxxo',
      kind: 'conveniencia',
      deleted_at: null,
    },
  ];
  mockPending = [
    { id: 'leche', name: 'Leche', quantity: 1, unit: 'pza' },
    { id: 'huevo', name: 'Huevo', quantity: 1, unit: 'pza' },
  ];
  clearDraft();
  setDraft({
    householdId: HOUSE,
    storeKey: 'costco',
    storeGuess: 'COSTCO',
    date: '2026-12-14',
    total: 79.5,
    lines: [line('l0', 'LECHE LALA', '27.50', 'leche'), line('l1', 'BOLSAS', '52.00')],
  });
});

describe('pantalla de revisión del ticket', () => {
  it('muestra lo leído: tienda detectada, fecha, total, renglones y el artículo emparejado', async () => {
    await render(<ReviewTicketScreen />);
    expect(screen.getByRole('radio', { name: 'Costco', selected: true })).toBeTruthy();
    expect(screen.getByLabelText('Fecha (dd/mm/aaaa)').props.value).toBe('14/12/2026');
    expect(screen.getByLabelText('Total del ticket').props.value).toBe('79.50');
    expect(screen.getByDisplayValue('LECHE LALA')).toBeTruthy();
    expect(screen.getByText('Marca como comprado: Leche')).toBeTruthy();
    expect(screen.getByText('Sin artículo de la lista')).toBeTruthy();
  });

  it('guarda lo confirmado con la tienda, la fecha y los importes', async () => {
    await render(<ReviewTicketScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar y marcar 1 comprados' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const input = save.mock.calls[0]![1];
    expect(input).toMatchObject({
      householdId: HOUSE,
      userId: 'u1',
      storeId: 's-costco',
      purchasedOn: '2026-12-14',
      total: 79.5,
      source: 'scan',
    });
    expect(
      input.lines.map((l: { description: string; total: number; itemId: string | null }) => [
        l.description,
        l.total,
        l.itemId,
      ]),
    ).toEqual([
      ['LECHE LALA', 27.5, 'leche'],
      ['BOLSAS', 52, null],
    ]);
    expect(goBack).toHaveBeenCalled();
  });

  it('corregir un importe y excluir un renglón cambia lo que se guarda', async () => {
    await render(<ReviewTicketScreen />);
    await fireEvent.changeText(screen.getAllByLabelText('Importe')[0]!, '28,50');
    await fireEvent(screen.getByLabelText('No incluir BOLSAS'), 'valueChange', false);
    await fireEvent.press(screen.getByRole('button', { name: /Guardar/ }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    const lines = save.mock.calls[0]![1].lines;
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ description: 'LECHE LALA', total: 28.5 });
  });

  it('una fecha inválida impide guardar y lo dice', async () => {
    await render(<ReviewTicketScreen />);
    await fireEvent.changeText(screen.getByLabelText('Fecha (dd/mm/aaaa)'), '31/02/2026');
    expect(screen.getByText('Escribe una fecha válida, por ejemplo 14/12/2026.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /Guardar/ }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText('Revisa la fecha y los importes marcados.')).toBeTruthy();
  });

  it('un importe inválido en un renglón incluido impide guardar y se marca', async () => {
    await render(<ReviewTicketScreen />);
    await fireEvent.changeText(screen.getAllByLabelText('Importe')[1]!, 'abc');
    await fireEvent.press(screen.getByRole('button', { name: /Guardar/ }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText('Importe inválido')).toBeTruthy();
  });

  it('avisa cuando los renglones no suman el total', async () => {
    await render(<ReviewTicketScreen />);
    await fireEvent.changeText(screen.getByLabelText('Total del ticket'), '200');
    expect(screen.getByText(/Los renglones suman \$79\.50, no \$200\.00/)).toBeTruthy();
  });

  it('elegir otro artículo para un renglón lo reasigna (uno a uno)', async () => {
    await render(<ReviewTicketScreen />);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Artículo para BOLSAS' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Leche' }));
    expect(screen.getByText('Marca como comprado: Leche')).toBeTruthy();
    expect(screen.getAllByText('Sin artículo de la lista')).toHaveLength(1); // ahora es LECHE LALA
  });

  it('sin tienda detectada permite crear la que se leyó', async () => {
    clearDraft();
    setDraft({
      householdId: HOUSE,
      storeKey: null,
      storeGuess: 'ABARROTES DOÑA MARY',
      date: null,
      total: null,
      lines: [line('l0', 'COCA', '18.00')],
    });
    await render(<ReviewTicketScreen />);
    expect(screen.getByText('Se leyó: ABARROTES DOÑA MARY')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Crear la tienda "ABARROTES DOÑA MARY"' }),
    );
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Costco', selected: false })).toBeTruthy(),
    );
  });

  it('captura a mano: borrador vacío, se agregan renglones y se guarda como manual', async () => {
    clearDraft();
    setDraft({
      householdId: HOUSE,
      storeKey: null,
      storeGuess: null,
      date: null,
      total: null,
      lines: [],
    });
    await render(<ReviewTicketScreen />);
    expect(screen.getByText('No encontré renglones. Agrégalos a mano.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar renglón' }));
    await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Tortillas');
    await fireEvent.changeText(screen.getByLabelText('Importe'), '22');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar ticket' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]![1]).toMatchObject({ source: 'manual', storeId: null });
  });

  it('sin ningún renglón válido no guarda', async () => {
    clearDraft();
    setDraft({
      householdId: HOUSE,
      storeKey: null,
      storeGuess: null,
      date: null,
      total: null,
      lines: [],
    });
    await render(<ReviewTicketScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar ticket' }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText('Incluye al menos un renglón.')).toBeTruthy();
  });

  it('si se perdió el borrador, no truena: invita a volver', async () => {
    clearDraft();
    await render(<ReviewTicketScreen />);
    expect(screen.getByText(/No pude leer el ticket/)).toBeTruthy();
  });
});
