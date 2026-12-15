/**
 * Sesión offline-first. La base local pertenece a un usuario y solo cambia de dueño aquí:
 *
 * - Al abrir, se usa de inmediato el último usuario (Supabase puede tardar ~30 s en rendirse
 *   sin red con el token vencido).
 * - Si la sesión deja de servir sin que la persona la cierre, sigue viendo sus datos y sus
 *   cambios pendientes se conservan hasta que vuelva a entrar.
 * - Si entra otra cuenta y hay cambios sin subir, se pide confirmación antes de descartarlos.
 */
import { isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { supabase } from '@/lib/supabase';

import {
  clearDbOwner,
  clearLastUser,
  loadDbOwner,
  loadLastUser,
  saveDbOwner,
  saveLastUser,
} from './lastUser';
import { INITIAL_SESSION, SessionContext, type SessionState } from './sessionContext';

export { useSession } from './sessionContext';

/** Lo que la sesión necesita saber de la base local. */
export type LocalStore = {
  pendingCount: () => Promise<number>;
  wipe: () => Promise<void>;
};

const SIGNED_OUT: SessionState = { ...INITIAL_SESSION, loading: false };

export function SessionProvider({
  children,
  localStore,
  onBeforeSignOut,
}: {
  children: ReactNode;
  /** Se llama (con la sesión todavía válida) al cerrar sesión; no debe tardar ni fallar. */
  onBeforeSignOut?: () => Promise<void>;
  localStore: LocalStore;
}) {
  const [state, setState] = useState<SessionState>(INITIAL_SESSION);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pendingSwitch = useRef<{ session: Session; owner: string } | null>(null);
  const signingOut = useRef(false);
  const sawSession = useRef(false);

  // Las transiciones se serializan: llegan eventos de auth mientras otra sigue en curso.
  const enqueue = useCallback((task: () => Promise<void>) => {
    const next = queue.current.then(task).catch((e) => console.warn('[session]', e));
    queue.current = next;
    return next;
  }, []);

  const adopt = useCallback(
    async (session: Session) => {
      const userId = session.user.id;
      const owner = await loadDbOwner();
      if (owner && owner !== userId) {
        const pending = await localStore.pendingCount();
        if (pending > 0) {
          pendingSwitch.current = { session, owner };
          // Si la app se cierra ahora, no debe abrir mostrando los datos de la otra cuenta.
          await clearLastUser();
          setState({ ...SIGNED_OUT, accountSwitch: { pending } });
          return;
        }
        await localStore.wipe();
      }
      await saveDbOwner(userId);
      await saveLastUser(userId);
      pendingSwitch.current = null;
      setState({ session, userId, loading: false, needsReauth: false, accountSwitch: null });
    },
    [localStore],
  );

  /** La sesión se perdió sin que la persona la cerrara. */
  const lose = useCallback(async () => {
    const lastUser = await loadLastUser();
    pendingSwitch.current = null;
    setState({ ...SIGNED_OUT, userId: lastUser, needsReauth: lastUser !== null });
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      const lastUser = await loadLastUser();
      if (!active) return;
      if (lastUser) {
        setState((s) => (s.loading ? { ...s, userId: lastUser, loading: false } : s));
      }
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      const session = data.session;
      if (session) {
        void enqueue(() => adopt(session));
      } else if (!sawSession.current) {
        // Sin red la sesión sigue guardada y se refrescará sola; lo demás exige entrar de nuevo.
        if (!error || !isAuthRetryableFetchError(error)) void enqueue(lose);
        else if (!lastUser) setState(SIGNED_OUT);
      }
    }
    void init();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        sawSession.current = true;
        void enqueue(() => adopt(session));
      } else if (event === 'SIGNED_OUT' && !signingOut.current) {
        void enqueue(lose);
      }
    });
    // Recomendación de Supabase para React Native; al volver a primer plano refresca ya.
    const app = AppState.addEventListener('change', (status) => {
      if (status === 'active') void supabase.auth.startAutoRefresh();
      else void supabase.auth.stopAutoRefresh();
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
      app.remove();
    };
  }, [adopt, enqueue, lose]);

  const signOut = useCallback(async () => {
    signingOut.current = true;
    try {
      await onBeforeSignOut?.().catch(() => undefined);
      // `local`: cierra este teléfono aunque no haya red.
      await supabase.auth.signOut({ scope: 'local' });
      await enqueue(async () => {
        await clearLastUser();
        await localStore.wipe();
        await clearDbOwner();
        pendingSwitch.current = null;
        setState(SIGNED_OUT);
      });
    } finally {
      signingOut.current = false;
    }
  }, [enqueue, localStore, onBeforeSignOut]);

  const deleteAccount = useCallback(async () => {
    const { error } = await supabase.rpc('delete_my_account');
    if (error) throw new Error(error.message);
    // La cuenta ya no existe: se cierra este teléfono y se borran sus datos locales.
    await signOut();
  }, [signOut]);

  const confirmAccountSwitch = useCallback(
    () =>
      enqueue(async () => {
        const next = pendingSwitch.current;
        if (!next) return;
        await localStore.wipe();
        await saveDbOwner(next.session.user.id);
        await adopt(next.session);
      }) as Promise<void>,
    [adopt, enqueue, localStore],
  );

  const cancelAccountSwitch = useCallback(async () => {
    const next = pendingSwitch.current;
    if (!next) return;
    pendingSwitch.current = null;
    await saveLastUser(next.owner);
    await supabase.auth.signOut({ scope: 'local' });
    await enqueue(lose);
  }, [enqueue, lose]);

  const value = useMemo(
    () => ({ ...state, signOut, deleteAccount, confirmAccountSwitch, cancelAccountSwitch }),
    [state, signOut, deleteAccount, confirmAccountSwitch, cancelAccountSwitch],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
