import { useEffect } from 'react';

import { useSession } from '@/features/auth/sessionContext';
import { powersync } from '@/lib/powersync';
import { connectSync } from '@/lib/sync';
import { whileVisible } from '@/lib/whileVisible';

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
    const connect = () =>
      void connectSync().catch((e) => console.warn('[sync] no se pudo conectar', e));
    connect();
    return whileVisible(connect, () => void powersync.disconnect());
  }, [userId, hasSession]);

  return null;
}
