import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import Join from '@/app/(app)/join';

import { acceptInvitation } from '../invites';
import { setPendingInvite } from '../pendingInvite';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), back: jest.fn() },
  // Ejecuta el efecto una vez, como lo haría el foco de la pantalla.
  useFocusEffect: (effect: () => void) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(effect, [effect]);
  },
}));
jest.mock('../invites', () => ({
  ...jest.requireActual('../invites'),
  acceptInvitation: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const acceptMock = jest.mocked(acceptInvitation);

describe('Join', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setPendingInvite(null);
  });

  it('rechaza un código con formato inválido sin llamar al servidor', async () => {
    await render(<Join />);
    await fireEvent.changeText(screen.getByLabelText('Código de invitación'), 'ab1');
    await fireEvent.press(screen.getByRole('button', { name: 'Unirme' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(acceptMock).not.toHaveBeenCalled();
  });

  it('acepta y navega al hogar', async () => {
    acceptMock.mockResolvedValue({ status: 'ok', householdId: 'h1' });
    await render(<Join />);
    await fireEvent.changeText(screen.getByLabelText('Código de invitación'), 'abc-234');
    await fireEvent.press(screen.getByRole('button', { name: 'Unirme' }));
    await waitFor(() => expect(acceptMock).toHaveBeenCalledWith('ABC234'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/household/[id]',
      params: { id: 'h1' },
    });
  });

  it.each([
    ['expired', 'Esa invitación venció. Pide una nueva.'],
    ['revoked', 'Esa invitación fue revocada.'],
    ['invalid', 'No encontramos ese código.'],
    ['rate_limited', 'Demasiados intentos. Espera unos minutos.'],
  ] as const)('muestra el mensaje para %s', async (status, text) => {
    acceptMock.mockResolvedValue({ status, householdId: null });
    await render(<Join />);
    await fireEvent.changeText(screen.getByLabelText('Código de invitación'), 'ABC234');
    await fireEvent.press(screen.getByRole('button', { name: 'Unirme' }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('precarga el código recibido por enlace', async () => {
    setPendingInvite('XYZ789');
    await render(<Join />);
    expect(screen.getByLabelText('Código de invitación').props.value).toBe('XYZ789');
  });
});
