import { router } from 'expo-router';

import { useSession } from '@/features/auth/sessionContext';

import { SessionExpiredView, SyncBannerView } from './SyncBannerView';
import { usePendingChanges, useSyncIndicator } from './useSyncIndicator';

/** Indicador visible de conexión, cambios pendientes y sesión vencida. */
export function SyncBanner() {
  const { needsReauth } = useSession();
  const indicator = useSyncIndicator();
  const pending = usePendingChanges();
  if (needsReauth) {
    return <SessionExpiredView pending={pending} onPress={() => router.push('/sign-in')} />;
  }
  return <SyncBannerView indicator={indicator} />;
}
