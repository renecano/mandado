import { fireEvent, render, screen } from '@testing-library/react-native';

import { SessionExpiredView, SyncBannerView } from '../SyncBannerView';
import { deriveSyncIndicator } from '../status';

const base = {
  connected: true,
  uploading: false,
  downloading: false,
  hasSynced: true,
  hasError: false,
  pending: 0,
};

describe('deriveSyncIndicator', () => {
  it('conectado y al día', () => {
    expect(deriveSyncIndicator(base)).toMatchObject({ level: 'ok', label: 'Conectado · al día' });
  });

  it('sin conexión muestra los cambios pendientes', () => {
    expect(deriveSyncIndicator({ ...base, connected: false })).toMatchObject({
      level: 'offline',
      label: 'Sin conexión',
    });
    expect(deriveSyncIndicator({ ...base, connected: false, pending: 1 }).label).toBe(
      'Sin conexión · 1 cambio pendiente',
    );
    expect(deriveSyncIndicator({ ...base, connected: false, pending: 3 }).label).toBe(
      'Sin conexión · 3 cambios pendientes',
    );
  });

  it('con conexión y cola pendiente está subiendo', () => {
    expect(deriveSyncIndicator({ ...base, pending: 2, uploading: true })).toMatchObject({
      level: 'syncing',
      pending: 2,
    });
  });

  it('error de subida con cambios pendientes', () => {
    expect(deriveSyncIndicator({ ...base, pending: 2, hasError: true }).level).toBe('error');
  });

  it('primera sincronización en curso', () => {
    expect(deriveSyncIndicator({ ...base, hasSynced: false })).toMatchObject({
      level: 'syncing',
      label: 'Sincronizando…',
    });
  });
});

describe('SyncBannerView', () => {
  it('es accesible: expone el texto como etiqueta', async () => {
    await render(
      <SyncBannerView
        indicator={{ level: 'offline', label: 'Sin conexión · 2 cambios pendientes', pending: 2 }}
      />,
    );
    expect(screen.getByLabelText('Sin conexión · 2 cambios pendientes')).toBeTruthy();
  });
});

describe('SessionExpiredView', () => {
  it('avisa los cambios sin subir y lleva a iniciar sesión', async () => {
    const onPress = jest.fn();
    await render(<SessionExpiredView pending={3} onPress={onPress} />);
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'Sesión vencida · cambios sin subir: 3. Toca para entrar',
      }),
    );
    expect(onPress).toHaveBeenCalled();
  });
});
