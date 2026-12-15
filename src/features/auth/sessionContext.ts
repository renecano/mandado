// Contexto de sesión sin dependencias pesadas (lo importan pantallas y pruebas).
import type { Session } from '@supabase/supabase-js';
import { createContext, useContext } from 'react';

export type SessionState = {
  /** Sesión de Supabase utilizable (null sin ella: sin red, o vencida). */
  session: Session | null;
  /** Usuario dueño de lo que se ve: el de la sesión o el último que inició sesión aquí. */
  userId: string | null;
  loading: boolean;
  /** La sesión ya no sirve: hay que volver a iniciar sesión para sincronizar. */
  needsReauth: boolean;
  /** Entró otra cuenta y quedan cambios sin subir de la anterior. */
  accountSwitch: { pending: number } | null;
};

export type SessionValue = SessionState & {
  /** Cierre de sesión voluntario: borra los datos locales. */
  signOut: () => Promise<void>;
  /**
   * Borra la cuenta en el servidor (necesita red) y luego cierra la sesión y los datos locales.
   * Lanza si el servidor no pudo: en ese caso no se cierra nada.
   */
  deleteAccount: () => Promise<void>;
  confirmAccountSwitch: () => Promise<void>;
  cancelAccountSwitch: () => Promise<void>;
};

export const INITIAL_SESSION: SessionState = {
  session: null,
  userId: null,
  loading: true,
  needsReauth: false,
  accountSwitch: null,
};

const noop = () => Promise.resolve();

export const SessionContext = createContext<SessionValue>({
  ...INITIAL_SESSION,
  signOut: noop,
  deleteAccount: noop,
  confirmAccountSwitch: noop,
  cancelAccountSwitch: noop,
});

export function useSession(): SessionValue {
  return useContext(SessionContext);
}
