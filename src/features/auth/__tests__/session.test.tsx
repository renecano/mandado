import { AuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';

import { type LocalStore, SessionProvider, useSession } from '../session';

const mockSecure = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockSecure.set(k, v),
  deleteItemAsync: async (k: string) => void mockSecure.delete(k),
}));

type Listener = (event: string, session: Session | null) => void;
let mockListener: Listener = () => undefined;
const mockAuth = {
  getSession: jest.fn(),
  signOut: jest.fn(),
  startAutoRefresh: jest.fn(),
  stopAutoRefresh: jest.fn(),
  onAuthStateChange: jest.fn((cb: Listener) => {
    mockListener = cb;
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  }),
};
const mockRpc = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    get auth() {
      return mockAuth;
    },
  },
}));

const session = (id: string) => ({ user: { id }, access_token: `token-${id}` }) as Session;
const noSession = (error: unknown = null) => ({ data: { session: null }, error });
const offline = () => noSession(new AuthRetryableFetchError('Network request failed', 0));

let pending = 0;
const store: LocalStore & { wipe: jest.Mock } = {
  pendingCount: async () => pending,
  wipe: jest.fn(async () => void (pending = 0)),
};

function Probe() {
  const s = useSession();
  return (
    <View>
      <Text testID="state">
        {[
          s.loading ? 'cargando' : 'listo',
          s.userId ?? '-',
          s.session ? 'con-sesion' : 'sin-sesion',
          s.needsReauth ? 'reauth' : '',
          s.accountSwitch ? `confirmar:${s.accountSwitch.pending}` : '',
        ]
          .filter(Boolean)
          .join(' ')}
      </Text>
      {(['signOut', 'deleteAccount', 'confirmAccountSwitch', 'cancelAccountSwitch'] as const).map(
        (action) => (
          <Pressable
            key={action}
            accessibilityRole="button"
            onPress={() => void s[action]().catch(() => undefined)}
          >
            <Text>{action}</Text>
          </Pressable>
        ),
      )}
    </View>
  );
}

const state = () => screen.getByTestId('state').props.children as string;
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const emit = async (event: string, s: Session | null) => {
  await act(async () => mockListener(event, s));
  await flush();
};
const press = async (label: string) => {
  await fireEvent.press(screen.getByText(label));
  await flush();
};

async function open() {
  await render(
    <SessionProvider localStore={store}>
      <Probe />
    </SessionProvider>,
  );
  await flush();
}

/** Este teléfono ya se usó con la cuenta `ana`. */
function phoneOfAna() {
  mockSecure.set('mandado.lastUser', 'ana');
  mockSecure.set('mandado.dbOwner', 'ana');
}

beforeEach(() => {
  mockSecure.clear();
  pending = 0;
  jest.clearAllMocks();
  mockRpc.mockResolvedValue({ data: null, error: null });
  mockAuth.getSession.mockResolvedValue(noSession());
  mockAuth.signOut.mockImplementation(async () => {
    mockListener('SIGNED_OUT', null);
    return { error: null };
  });
});

describe('sesión vencida sin conexión', () => {
  it('abre de inmediato con los datos locales aunque getSession tarde', async () => {
    phoneOfAna();
    mockAuth.getSession.mockReturnValue(new Promise(() => undefined));
    await open();
    expect(state()).toBe('listo ana sin-sesion');
  });

  it('sin red no pide iniciar sesión y al volver la red recupera la sesión', async () => {
    phoneOfAna();
    pending = 3;
    mockAuth.getSession.mockResolvedValue(offline());
    await open();
    expect(state()).toBe('listo ana sin-sesion');
    await emit('TOKEN_REFRESHED', session('ana'));
    expect(state()).toBe('listo ana con-sesion');
    expect(store.wipe).not.toHaveBeenCalled();
  });

  it('sesión revocada: sigue en sus datos, pide entrar de nuevo y conserva la cola', async () => {
    phoneOfAna();
    pending = 3;
    mockAuth.getSession.mockResolvedValue({ data: { session: session('ana') }, error: null });
    await open();
    await emit('SIGNED_OUT', null);
    expect(state()).toBe('listo ana sin-sesion reauth');
    expect(store.wipe).not.toHaveBeenCalled();

    await emit('SIGNED_IN', session('ana'));
    expect(state()).toBe('listo ana con-sesion');
    expect(store.wipe).not.toHaveBeenCalled();
  });

  it('refresh rechazado al abrir: datos locales y aviso de volver a entrar', async () => {
    phoneOfAna();
    await open();
    expect(state()).toBe('listo ana sin-sesion reauth');
    expect(store.wipe).not.toHaveBeenCalled();
  });

  it('instalación nueva sin sesión: pantalla de inicio de sesión', async () => {
    await open();
    expect(state()).toBe('listo - sin-sesion');
  });
});

describe('entra otra cuenta', () => {
  async function anaExpiredThenBeto() {
    phoneOfAna();
    await open();
    await emit('SIGNED_IN', session('beto'));
  }

  it('con cambios pendientes pide confirmación y no toca ni muestra nada', async () => {
    pending = 2;
    await anaExpiredThenBeto();
    expect(state()).toBe('listo - sin-sesion confirmar:2');
    expect(store.wipe).not.toHaveBeenCalled();
    expect(mockSecure.get('mandado.dbOwner')).toBe('ana');
    // Si la app se cierra aquí, no debe reabrir con los datos de Ana a la vista.
    expect(mockSecure.has('mandado.lastUser')).toBe(false);
    // Un refresco del token de Beto no se salta la confirmación.
    await emit('TOKEN_REFRESHED', session('beto'));
    expect(state()).toBe('listo - sin-sesion confirmar:2');
  });

  it('al confirmar se descartan y entra la cuenta nueva', async () => {
    pending = 2;
    await anaExpiredThenBeto();
    await press('confirmAccountSwitch');
    expect(store.wipe).toHaveBeenCalled();
    expect(state()).toBe('listo beto con-sesion');
    expect(mockSecure.get('mandado.dbOwner')).toBe('beto');
  });

  it('al cancelar se conservan los datos de la cuenta anterior', async () => {
    pending = 2;
    await anaExpiredThenBeto();
    await press('cancelAccountSwitch');
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(store.wipe).not.toHaveBeenCalled();
    expect(state()).toBe('listo ana sin-sesion reauth');
    expect(mockSecure.get('mandado.dbOwner')).toBe('ana');
  });

  it('sin cambios pendientes se limpia y entra sin preguntar', async () => {
    await anaExpiredThenBeto();
    expect(store.wipe).toHaveBeenCalledTimes(1);
    expect(state()).toBe('listo beto con-sesion');
  });
});

describe('cerrar sesión a propósito', () => {
  it('funciona sin red, borra los datos locales y no pide volver a entrar', async () => {
    phoneOfAna();
    mockAuth.getSession.mockResolvedValue(offline());
    await open();
    await press('signOut');
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(store.wipe).toHaveBeenCalled();
    expect(state()).toBe('listo - sin-sesion');
    expect([...mockSecure.keys()]).toEqual([]);
  });
});

describe('borrar la cuenta', () => {
  it('borra en el servidor y luego cierra sesión y borra los datos locales', async () => {
    phoneOfAna();
    mockAuth.getSession.mockResolvedValue({ data: { session: session('ana') }, error: null });
    await open();
    await press('deleteAccount');
    expect(mockRpc).toHaveBeenCalledWith('delete_my_account');
    expect(store.wipe).toHaveBeenCalled();
    expect(state()).toBe('listo - sin-sesion');
    expect([...mockSecure.keys()]).toEqual([]);
  });

  it('si el servidor falla (sin red) no se cierra nada: la cuenta y los datos siguen', async () => {
    phoneOfAna();
    mockAuth.getSession.mockResolvedValue({ data: { session: session('ana') }, error: null });
    mockRpc.mockResolvedValue({ data: null, error: { message: 'Network request failed' } });
    await open();
    await press('deleteAccount');
    expect(store.wipe).not.toHaveBeenCalled();
    expect(mockAuth.signOut).not.toHaveBeenCalled();
    expect(state()).toBe('listo ana con-sesion');
  });
});
