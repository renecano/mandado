import { usePowerSync, useQuery } from '@powersync/react';
import { useCallback, useEffect, useState } from 'react';
import { Switch, View } from 'react-native';

import { Text } from '@/components/Text';
import { Header, SectionTitle } from '@/components/Header';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { PREFS_QUERY, type PrefKey, prefsFromRow, setPref } from '@/data/prefsRepo';
import { useSession } from '@/features/auth/session';
import { enablePush, getPushPermission, type PushPermission } from '@/features/notifications/push';
import { t, type TranslationKey } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

const KINDS: { key: PrefKey; label: TranslationKey; hint: TranslationKey }[] = [
  { key: 'items_added', label: 'notifications.itemsAdded', hint: 'notifications.itemsAddedHint' },
  { key: 'store_trips', label: 'notifications.storeTrips', hint: 'notifications.storeTripsHint' },
  { key: 'comments', label: 'notifications.comments', hint: 'notifications.commentsHint' },
];

export default function NotificationsScreen() {
  const theme = useTheme();
  const db = usePowerSync();
  const { userId } = useSession();
  const { data } = useQuery<Record<PrefKey, number | null>>(PREFS_QUERY, [userId ?? '']);
  const prefs = prefsFromRow(data[0]);
  const [permission, setPermission] = useState<PushPermission>('undetermined');
  const [message, setMessage] = useState<TranslationKey | null>(null);

  useEffect(() => {
    getPushPermission().then(setPermission, () => undefined);
  }, []);

  const enable = useCallback(async () => {
    const result = await enablePush();
    setPermission(await getPushPermission());
    setMessage(
      result.ok
        ? 'notifications.enabled'
        : result.reason === 'denied'
          ? 'notifications.denied'
          : result.reason === 'unavailable'
            ? 'notifications.unavailable'
            : 'notifications.server',
    );
  }, []);

  return (
    <Screen>
      <Header title={t('notifications.title')} onBack={() => goBack('/profile')} />
      <Text tone="textMuted">{t('notifications.subtitle')}</Text>

      <SectionTitle>{t('notifications.thisPhone')}</SectionTitle>
      {permission === 'granted' && message === null ? (
        <Text tone="success">{t('notifications.enabled')}</Text>
      ) : (
        <Button label={t('notifications.enable')} onPress={() => void enable()} />
      )}
      {message ? (
        <Text
          accessibilityRole="alert"
          style={{
            color: message === 'notifications.enabled' ? theme.success : theme.danger,
          }}
        >
          {t(message)}
        </Text>
      ) : null}

      <SectionTitle>{t('notifications.kinds')}</SectionTitle>
      {KINDS.map(({ key, label, hint }) => (
        <View
          key={key}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: MIN_TOUCH + 16 }}
        >
          <View style={{ flex: 1 }}>
            <Text kind="item">{t(label)}</Text>
            <Text kind="small" tone="textMuted">
              {t(hint)}
            </Text>
          </View>
          <Switch
            accessibilityLabel={t(label)}
            value={prefs[key]}
            onValueChange={(value) => void setPref(db, userId ?? '', key, value)}
            trackColor={{ true: theme.primary, false: theme.borderStrong }}
            thumbColor={theme.surface}
          />
        </View>
      ))}
    </Screen>
  );
}
