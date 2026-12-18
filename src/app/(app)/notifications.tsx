import { usePowerSync, useQuery } from '@powersync/react';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('household.back')}
          onPress={() => goBack('/profile')}
          style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 28, color: theme.text }}>‹</Text>
        </Pressable>
        <Text
          accessibilityRole="header"
          style={{ flex: 1, fontSize: 28, fontWeight: '700', color: theme.text }}
        >
          {t('notifications.title')}
        </Text>
      </View>
      <Text style={{ fontSize: 16, color: theme.textMuted }}>{t('notifications.subtitle')}</Text>

      <Text
        accessibilityRole="header"
        style={{ fontSize: 20, fontWeight: '700', color: theme.text }}
      >
        {t('notifications.thisPhone')}
      </Text>
      {permission === 'granted' && message === null ? (
        <Text style={{ fontSize: 16, color: theme.success }}>{t('notifications.enabled')}</Text>
      ) : (
        <Button label={t('notifications.enable')} onPress={() => void enable()} />
      )}
      {message ? (
        <Text
          accessibilityRole="alert"
          style={{
            fontSize: 16,
            color: message === 'notifications.enabled' ? theme.success : theme.danger,
          }}
        >
          {t(message)}
        </Text>
      ) : null}

      <Text
        accessibilityRole="header"
        style={{ fontSize: 20, fontWeight: '700', color: theme.text }}
      >
        {t('notifications.kinds')}
      </Text>
      {KINDS.map(({ key, label, hint }) => (
        <View
          key={key}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: MIN_TOUCH + 16 }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: '600', color: theme.text }}>{t(label)}</Text>
            <Text style={{ fontSize: 14, color: theme.textMuted }}>{t(hint)}</Text>
          </View>
          <Switch
            accessibilityLabel={t(label)}
            value={prefs[key]}
            onValueChange={(value) => void setPref(db, userId ?? '', key, value)}
            trackColor={{ true: theme.primary, false: theme.borderStrong }}
          />
        </View>
      ))}
    </Screen>
  );
}
