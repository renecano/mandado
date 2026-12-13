import { useEffect } from 'react';

import { useSession } from '@/features/auth/sessionContext';
import { powersync } from '@/lib/powersync';
import { connectSync } from '@/lib/sync';

/**
 * Conecta PowerSync mientras hay una sesión utilizable. Qué usuario posee la base local lo
 * decide SessionProvider antes de exponer la sesión.
 */
export function SyncManager() {
  const { session, userId } = useSession();
  const hasSession = session !== null;

  useEffect(() => {
    if (!userId || !hasSession) {
      // Sin red o sin sesión se trabaja sobre lo local; la cola se conserva.
      void powersync.disconnect();
      return;
    }
    connectSync().catch((e) => console.warn('[sync] no se pudo conectar', e));
  }, [userId, hasSession]);

  return null;
}
