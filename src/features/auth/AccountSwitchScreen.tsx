import { Text } from '@/components/Text';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { t } from '@/lib/i18n';

import { useSession } from './sessionContext';

/** Confirmación antes de descartar cambios sin subir de otra cuenta. */
export function AccountSwitchScreen() {
  const { accountSwitch, confirmAccountSwitch, cancelAccountSwitch } = useSession();
  if (!accountSwitch) return null;
  return (
    <Screen>
      <Text accessibilityRole="header" kind="title">
        {t('switch.title')}
      </Text>
      <Text tone="textMuted">{t('switch.body', { count: accountSwitch.pending })}</Text>
      <Button label={t('switch.cancel')} onPress={() => void cancelAccountSwitch()} />
      <Button
        variant="destroy"
        label={t('switch.discard')}
        onPress={() => void confirmAccountSwitch()}
      />
    </Screen>
  );
}
