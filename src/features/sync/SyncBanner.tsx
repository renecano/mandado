import { SyncBannerView } from './SyncBannerView';
import { useSyncIndicator } from './useSyncIndicator';

/** Indicador visible de conexión y cambios pendientes por subir. */
export function SyncBanner() {
  return <SyncBannerView indicator={useSyncIndicator()} />;
}
