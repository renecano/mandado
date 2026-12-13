import { Text } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { t } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

import { useSession } from './sessionContext';

/** Confirmación antes de descartar cambios sin subir de otra cuenta. */
export function AccountSwitchScreen() {
  const theme = useTheme();
  const { accountSwitch, confirmAccountSwitch, cancelAccountSwitch } = useSession();
  if (!accountSwitch) return null;
  return (
    <Screen>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 26, fontWeight: '700', color: theme.text }}
      >
        {t('switch.title')}
      </Text>
      <Text style={{ fontSize: 16, color: theme.textMuted }}>
        {t('switch.body', { count: accountSwitch.pending })}
      </Text>
      <Button label={t('switch.cancel')} onPress={() => void cancelAccountSwitch()} />
      <Button
        variant="danger"
        label={t('switch.discard')}
        onPress={() => void confirmAccountSwitch()}
      />
    </Screen>
  );
}
