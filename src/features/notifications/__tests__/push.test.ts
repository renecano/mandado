import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

import { enablePush, getPushPermission, refreshPushRegistration, unregisterPush } from '../push';

// jest.mock se eleva por encima de los imports.
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  setNotificationHandler: jest.fn(),
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  AndroidImportance: { HIGH: 4 },
}));
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));

const mockExpo = Notifications as unknown as {
  getPermissionsAsync: jest.Mock;
  requestPermissionsAsync: jest.Mock;
  getExpoPushTokenAsync: jest.Mock;
  setNotificationChannelAsync: jest.Mock;
};
const mockRpc = supabase.rpc as unknown as jest.Mock;

const TOKEN = 'ExponentPushToken[abc]';

beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
  mockRpc.mockResolvedValue({ error: null });
  mockExpo.getExpoPushTokenAsync.mockResolvedValue({ data: TOKEN });
});

afterEach(() => jest.restoreAllMocks());

describe('getPushPermission', () => {
  it.each([
    ['granted', 'granted'],
    ['denied', 'denied'],
    ['undetermined', 'undetermined'],
  ])('traduce %s', async (status, expected) => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status });
    expect(await getPushPermission()).toBe(expected);
  });
});

describe('enablePush', () => {
  it('con permiso ya concedido registra el token en el servidor', async () => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    expect(await enablePush()).toEqual({ ok: true, token: TOKEN });
    expect(mockRpc).toHaveBeenCalledWith('register_push_token', {
      p_token: TOKEN,
      p_platform: 'android',
    });
    expect(mockExpo.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('crea el canal de Android antes de pedir el permiso y el token', async () => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' });
    mockExpo.requestPermissionsAsync.mockResolvedValue({ granted: true });
    await enablePush();
    const channel = mockExpo.setNotificationChannelAsync.mock.invocationCallOrder[0]!;
    const token = mockExpo.getExpoPushTokenAsync.mock.invocationCallOrder[0]!;
    expect(channel).toBeLessThan(token);
  });

  it('si la persona niega el permiso no registra nada', async () => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' });
    mockExpo.requestPermissionsAsync.mockResolvedValue({ granted: false });
    expect(await enablePush()).toEqual({ ok: false, reason: 'denied' });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('un permiso bloqueado antes no vuelve a preguntar', async () => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'denied' });
    expect(await enablePush()).toEqual({ ok: false, reason: 'denied' });
    expect(mockExpo.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('si el build no trae Firebase el token falla y se informa como no disponible', async () => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockExpo.getExpoPushTokenAsync.mockRejectedValue(
      new Error('Default FirebaseApp is not initialized'),
    );
    expect(await enablePush()).toEqual({ ok: false, reason: 'unavailable' });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('si el servidor rechaza el registro lo informa', async () => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockRpc.mockResolvedValue({ error: { message: 'sin red' } });
    expect(await enablePush()).toEqual({ ok: false, reason: 'server' });
  });
});

describe('refreshPushRegistration', () => {
  it('sin permiso no hace nada (no pide permiso por su cuenta)', async () => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' });
    await refreshPushRegistration();
    expect(mockExpo.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('con permiso vuelve a registrar el token', async () => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    await refreshPushRegistration();
    expect(mockRpc).toHaveBeenCalledWith(
      'register_push_token',
      expect.objectContaining({ p_token: TOKEN }),
    );
  });
});

describe('unregisterPush', () => {
  it('quita el token de la cuenta', async () => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    await unregisterPush();
    expect(mockRpc).toHaveBeenCalledWith('unregister_push_token', { p_token: TOKEN });
  });

  it('nunca lanza: sin red o sin Firebase cerrar sesión debe seguir', async () => {
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockExpo.getExpoPushTokenAsync.mockRejectedValue(new Error('x'));
    await expect(unregisterPush()).resolves.toBeUndefined();
  });

  it('no espera para siempre si el servidor no contesta', async () => {
    jest.useFakeTimers();
    mockExpo.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockRpc.mockReturnValue(new Promise(() => undefined));
    const done = unregisterPush(50);
    await jest.advanceTimersByTimeAsync(60);
    await expect(done).resolves.toBeUndefined();
    jest.useRealTimers();
  });
});
