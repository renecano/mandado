/**
 * Navegación real: monta las rutas de `src/app` con sus layouts y el SessionProvider.
 * Solo se sustituyen los servicios (Supabase, SecureStore, PowerSync).
 */
import type { Session } from '@supabase/supabase-js';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { setPendingInvite } from '@/features/households/pendingInvite';

const mockSecure = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockSecure.set(k, v),
  deleteItemAsync: async (k: string) => void mockSecure.delete(k),
}));

type Listener = (event: string, session: Session | null) => void;
let mockListener: Listener = () => undefined;
let mockSession: Session | null = null;
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: mockSession }, error: null }),
      signOut: async () => ({ error: null }),
      startAutoRefresh: () => undefined,
      stopAutoRefresh: () => undefined,
      onAuthStateChange: (cb: Listener) => {
        mockListener = cb;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
    },
  },
}));
jest.mock('@/lib/powersync', () => ({ powersync: {} }));
// Los avisos push necesitan módulos nativos que Jest no tiene: se prueban aparte.
jest.mock('expo-notifications', () => ({
  useLastNotificationResponse: () => undefined,
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
}));
jest.mock('@/features/notifications/push', () => ({
  installForegroundHandler: () => undefined,
  refreshPushRegistration: async () => undefined,
  unregisterPush: async () => undefined,
  getPushPermission: async () => 'undetermined',
  enablePush: async () => ({ ok: false, reason: 'denied' }),
}));
jest.mock('@/features/auth/localStore', () => ({
  localStore: { pendingCount: async () => 0, wipe: async () => undefined },
}));
jest.mock('@/features/sync/SyncManager', () => ({ SyncManager: () => null }));
jest.mock('@powersync/react', () => {
  const { createContext } = jest.requireActual<typeof import('react')>('react');
  const db = { getUploadQueueStats: async () => ({ count: 0 }) };
  const status = { connected: false, hasSynced: true, dataFlowStatus: {} };
  return {
    PowerSyncContext: createContext(db),
    usePowerSync: () => db,
    useStatus: () => status,
    useQuery: (sql: string) => ({
      data: /FROM profiles/.test(sql)
        ? [{ id: 'ana', display_name: 'Ana', avatar_color: '#2563eb' }]
        : [],
      isLoading: false,
    }),
  };
});

const session = { user: { id: 'ana' }, access_token: 't' } as Session;

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await jest.advanceTimersByTimeAsync(10);
  });

async function open(initialUrl = '/') {
  const app = await renderRouter('./src/app', { initialUrl });
  await settle();
  return app;
}

const signedIn = () => {
  mockSession = session;
};

/** La persona ya había entrado, pero la sesión dejó de servir. */
const expired = () => mockSecure.set('mandado.lastUser', 'ana');

const press = async (name: string) => {
  await fireEvent.press(screen.getByRole('button', { name }));
  await settle();
};

beforeEach(() => {
  mockSecure.clear();
  mockSession = null;
  setPendingInvite(null);
});

describe('sin sesión', () => {
  it.each(['/', '/sign-in', '/profile', '/join', '/household/h1', '/list/l1', '/no-existe'])(
    'abrir %s termina en /sign-in',
    async (url) => {
      const app = await open(url);
      expect(app.getPathname()).toBe('/sign-in');
      expect(screen.getByLabelText('Correo electrónico')).toBeTruthy();
    },
  );

  it.each(['/verify', '/verify?email=', '/verify?email=no-es-correo'])(
    'abrir %s redirige a /sign-in',
    async (url) => {
      const app = await open(url);
      expect(app.getPathname()).toBe('/sign-in');
      expect(screen.queryByText(/Escribe el código/)).toBeNull();
    },
  );

  it('un enlace de invitación termina en /sign-in', async () => {
    const app = await open('/invite/ABCD2345');
    expect(app.getPathname()).toBe('/sign-in');
  });

  it('"Usar otro correo" sin historial lleva a /sign-in', async () => {
    const app = await open('/verify?email=ana%40correo.mx');
    await act(async () => {
      // Deja /verify como única pantalla, como cuando se abre por enlace o tras recargar.
      router.dismissAll();
      router.replace('/verify?email=ana%40correo.mx');
    });
    await settle();
    expect(app.getPathname()).toBe('/verify');
    await press('Usar otro correo');
    expect(app.getPathname()).toBe('/sign-in');
  });

  it('"Usar otro correo" con historial regresa a /sign-in', async () => {
    const app = await open();
    await act(async () => router.push('/verify?email=ana%40correo.mx'));
    await settle();
    await press('Usar otro correo');
    expect(app.getPathname()).toBe('/sign-in');
  });

  it('al entrar pasa a la app y al cerrar sesión vuelve a /sign-in', async () => {
    const app = await open();
    await act(async () => mockListener('SIGNED_IN', session));
    await settle();
    expect(app.getPathname()).toBe('/');
    expect(screen.getByRole('button', { name: 'Crear hogar' })).toBeTruthy();

    await act(async () => router.push('/profile'));
    await settle();
    await press('Cerrar sesión');
    expect(app.getPathname()).toBe('/sign-in');
    expect(screen.getByLabelText('Correo electrónico')).toBeTruthy();
  });
});

describe('con sesión', () => {
  it('abre en la app', async () => {
    signedIn();
    const app = await open();
    expect(app.getPathname()).toBe('/');
    expect(app.getSegments()[0]).toBe('(app)');
    expect(screen.getByRole('button', { name: 'Crear hogar' })).toBeTruthy();
  });

  it.each(['/sign-in', '/verify?email=ana%40correo.mx'])(
    '%s no se muestra: queda en la app',
    async (url) => {
      signedIn();
      const app = await open(url);
      expect(app.getSegments()[0]).toBe('(app)');
      expect(screen.queryByLabelText('Correo electrónico')).toBeNull();
    },
  );

  // Pantallas a las que se puede llegar por enlace directo, sin historial detrás.
  it.each([
    ['/join', 'Cancelar'],
    ['/profile', 'Cancelar'],
    ['/household/new', 'Cancelar'],
  ])('salir de %s abierto por enlace lleva al inicio', async (url, button) => {
    signedIn();
    const app = await open(url);
    expect(app.getPathname()).toBe(url);
    await press(button);
    expect(app.getPathname()).toBe('/');
  });

  it('un enlace de invitación abre "Unirme" y se puede cancelar', async () => {
    signedIn();
    const app = await open('/invite/ABCD2345');
    expect(app.getPathname()).toBe('/join');
    await press('Cancelar');
    expect(app.getPathname()).toBe('/');
  });
});

describe('sesión vencida', () => {
  it('abre en la app, y en /sign-in se puede seguir sin sesión', async () => {
    expired();
    const app = await open();
    expect(app.getSegments()[0]).toBe('(app)');

    await act(async () => router.push('/sign-in'));
    await settle();
    expect(app.getPathname()).toBe('/sign-in');
    await press('Seguir sin sesión');
    expect(app.getSegments()[0]).toBe('(app)');
  });

  it('/verify sin correo no atora: redirige a /sign-in', async () => {
    expired();
    const app = await open('/verify');
    expect(app.getPathname()).toBe('/sign-in');
  });
});
