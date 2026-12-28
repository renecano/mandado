import { Text } from '@/components/Text';
import { t } from '@/lib/i18n';

const installed =
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;
const isIos =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);

/** Cómo ponerla en la pantalla de inicio. Desaparece cuando ya se abrió desde ahí. */
export function InstallHint() {
  if (installed) return null;
  return (
    <Text kind="small" tone="textMuted">
      {t(isIos ? 'install.ios' : 'install.other')}
    </Text>
  );
}
