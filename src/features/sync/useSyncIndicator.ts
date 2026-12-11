import { usePowerSync, useStatus } from '@powersync/react';
import { useEffect, useState } from 'react';

import { deriveSyncIndicator, type SyncIndicator } from './status';

/** Cambios locales aún sin subir (cola de PowerSync). */
export function usePendingChanges(): number {
  const db = usePowerSync();
  const status = useStatus();
  const [pending, setPending] = useState(0);

  useEffect(() => {
    let active = true;
    const refresh = () =>
      db
        .getUploadQueueStats()
        .then((s) => active && setPending(s.count))
        .catch(() => undefined);
    void refresh();
    // Las escrituras locales no emiten un evento de estado: se consulta cada segundo.
    const id = setInterval(refresh, 1000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [db, status]);

  return pending;
}

export function useSyncIndicator(): SyncIndicator {
  const status = useStatus();
  const pending = usePendingChanges();
  return deriveSyncIndicator({
    connected: status.connected,
    uploading: status.dataFlowStatus.uploading ?? false,
    downloading: status.dataFlowStatus.downloading ?? false,
    hasSynced: status.hasSynced,
    hasError: !!status.dataFlowStatus.uploadError,
    pending,
  });
}
