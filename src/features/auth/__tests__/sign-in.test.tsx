import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { requestOtp } from '@/features/auth/otp';

import SignIn from '@/app/(auth)/sign-in';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
}));
jest.mock('@/features/auth/otp', () => ({ requestOtp: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const requestOtpMock = jest.mocked(requestOtp);

describe('SignIn', () => {
  beforeEach(() => jest.clearAllMocks());

  it('rechaza un correo inválido sin llamar al servidor', async () => {
    await render(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'no-es-correo');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar código' }));
    expect(await screen.findByText('Escribe un correo válido.')).toBeTruthy();
    expect(requestOtpMock).not.toHaveBeenCalled();
  });

  it('pide el código y navega a la verificación con el correo normalizado', async () => {
    requestOtpMock.mockResolvedValue({ ok: true });
    await render(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), ' Ana@Correo.mx ');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar código' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/verify',
        params: { email: 'ana@correo.mx' },
      }),
    );
  });

  it('muestra error si el servidor falla y no navega', async () => {
    requestOtpMock.mockResolvedValue({ ok: false, message: 'rate limit' });
    await render(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'ana@correo.mx');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar código' }));
    expect(await screen.findByText('Algo salió mal. Intenta de nuevo.')).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });
});
