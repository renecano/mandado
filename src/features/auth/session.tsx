import type { Session } from '@supabase/supabase-js';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';

import { supabase } from '@/lib/supabase';

import { clearLastUser, loadLastUser, saveLastUser } from './lastUser';

type SessionState = {
  /** Sesión de Supabase (null si no hay o si se abrió sin conexión). */
  session: Session | null;
  /** Usuario conocido: de la sesión o, sin red, el último que inició sesión. */
  userId: string | null;
  loading: boolean;
};

const SessionContext = createContext<SessionState>({ session: null, userId: null, loading: true });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ session: null, userId: null, loading: true });

  useEffect(() => {
    let active = true;

    async function init() {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      if (data.session) {
        void saveLastUser(data.session.user.id);
        setState({ session: data.session, userId: data.session.user.id, loading: false });
        return;
      }
      // Sin sesión utilizable (p. ej. sin red al abrir): usa el último usuario conocido.
      const lastUser = await loadLastUser();
      if (active) setState({ session: null, userId: lastUser, loading: false });
    }
    void init();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        void saveLastUser(session.user.id);
        setState({ session, userId: session.user.id, loading: false });
      } else if (event === 'SIGNED_OUT') {
        void clearLastUser();
        setState({ session: null, userId: null, loading: false });
      }
      // INITIAL_SESSION sin sesión lo resuelve init() (puede haber usuario offline).
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo(() => state, [state]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  return useContext(SessionContext);
}
