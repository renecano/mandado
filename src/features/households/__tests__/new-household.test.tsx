import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import NewHousehold from '@/app/(app)/household/new';

import { createHousehold } from '../api';

jest.mock('expo-router', () => ({ router: { replace: jest.fn(), back: jest.fn() } }));
jest.mock('../api', () => ({
  ...jest.requireActual('../api'),
  createHousehold: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const createMock = jest.mocked(createHousehold);

describe('NewHousehold', () => {
  beforeEach(() => jest.clearAllMocks());

  it('no crea con nombre vacío', async () => {
    await render(<NewHousehold />);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText(/entre 1 y 60/)).toBeTruthy();
    expect(createMock).not.toHaveBeenCalled();
  });

  it('crea el hogar con la primera lista por defecto y navega a su detalle', async () => {
    createMock.mockResolvedValue('abc');
    await render(<NewHousehold />);
    await fireEvent.changeText(screen.getByLabelText('Nombre del hogar'), 'Familia Pérez');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(createMock).toHaveBeenCalledWith('Familia Pérez', 'Casa'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/household/[id]',
      params: { id: 'abc' },
    });
  });

  it('muestra error si la creación falla', async () => {
    createMock.mockRejectedValue(new Error('x'));
    await render(<NewHousehold />);
    await fireEvent.changeText(screen.getByLabelText('Nombre del hogar'), 'Familia');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Algo salió mal. Intenta de nuevo.')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
