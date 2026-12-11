import { useEffect } from 'react';

import { clearDbOwner, loadDbOwner, saveDbOwner } from '@/features/auth/lastUser';
import { useSession } from '@/features/auth/session';
import { powersync } from '@/lib/powersync';
import { connectSync } from '@/lib/sync';

/**
 * Conecta PowerSync cuando hay sesión. La base local pertenece a un usuario: si entra
 * otro distinto en el mismo dispositivo, se limpia antes de sincronizar.
 */
export function SyncManager() {
  const { session, userId } = useSession();
  const hasSession = session !== null;

  useEffect(() => {
    if (!userId) {
      void powersync.disconnect();
      return;
    }
    if (!hasSession) return; // abierto sin red: se usa lo local; se conecta al volver la sesión
    let cancelled = false;
    (async () => {
      const owner = await loadDbOwner();
      if (owner && owner !== userId) await powersync.disconnectAndClear();
      await saveDbOwner(userId);
      if (!cancelled) await connectSync();
    })().catch((e) => console.warn('[sync] no se pudo conectar', e));
    return () => {
      cancelled = true;
    };
  }, [userId, hasSession]);

  return null;
}

/** Cierra sesión y borra los datos locales del dispositivo. */
export async function wipeLocalData(): Promise<void> {
  await powersync.disconnectAndClear();
  await clearDbOwner();
}
