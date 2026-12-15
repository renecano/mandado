import { fireEvent, render, screen } from '@testing-library/react-native';

import DeleteAccountScreen from '@/app/(app)/delete-account';

const mockDelete = jest.fn();
let mockSession: object | null = { access_token: 't' };
let mockPending = 0;
let mockMemberships: Record<string, unknown>[] = [];

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@powersync/react', () => ({ useQuery: () => ({ data: mockMemberships }) }));
jest.mock('@/features/sync/useSyncIndicator', () => ({ usePendingChanges: () => mockPending }));
jest.mock('@/features/auth/sessionContext', () => ({
  useSession: () => ({ userId: 'u1', session: mockSession, deleteAccount: mockDelete }),
}));
jest.mock('@/lib/navigation', () => ({ goBack: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  mockSession = { access_token: 't' };
  mockPending = 0;
  mockMemberships = [
    { id: 'a', name: 'Casa', members: 2 },
    { id: 'b', name: 'Mi hogar', members: 1 },
  ];
  mockDelete.mockResolvedValue(undefined);
});

const confirmButton = () => screen.getByRole('button', { name: 'Borrar mi cuenta para siempre' });

describe('pantalla de borrar cuenta', () => {
  it('explica qué se borra y qué se queda, con los nombres de los hogares', async () => {
    await render(<DeleteAccountScreen />);
    expect(screen.getByText(/se borran completos.*Mi hogar/)).toBeTruthy();
    expect(screen.getByText(/sin tu nombre.*Casa/)).toBeTruthy();
  });

  it('el botón no se activa hasta escribir BORRAR', async () => {
    await render(<DeleteAccountScreen />);
    expect(confirmButton().props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Escribe BORRAR para confirmar'), 'borrar');
    expect(confirmButton().props.accessibilityState.disabled).toBe(false);
  });

  it('sin conexión (sin sesión) no deja borrar y lo dice', async () => {
    mockSession = null;
    await render(<DeleteAccountScreen />);
    await fireEvent.changeText(screen.getByLabelText('Escribe BORRAR para confirmar'), 'BORRAR');
    expect(confirmButton().props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText(/Necesitas conexión/)).toBeTruthy();
  });

  it('avisa de los cambios sin subir', async () => {
    mockPending = 4;
    await render(<DeleteAccountScreen />);
    expect(screen.getByText('Tienes 4 cambios sin subir. Se perderán.')).toBeTruthy();
  });

  it('confirma y borra', async () => {
    await render(<DeleteAccountScreen />);
    await fireEvent.changeText(screen.getByLabelText('Escribe BORRAR para confirmar'), 'BORRAR');
    await fireEvent.press(confirmButton());
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it('si el servidor falla muestra el error y no pierde nada', async () => {
    mockDelete.mockRejectedValue(new Error('x'));
    await render(<DeleteAccountScreen />);
    await fireEvent.changeText(screen.getByLabelText('Escribe BORRAR para confirmar'), 'BORRAR');
    await fireEvent.press(confirmButton());
    expect(await screen.findByText(/No se pudo borrar la cuenta/)).toBeTruthy();
  });
});
