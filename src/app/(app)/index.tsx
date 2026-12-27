import { useQuery } from '@powersync/react';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { useProfile } from '@/features/auth/profile';
import { HOUSEHOLDS_QUERY, type HouseholdRow } from '@/data/householdsRepo';
import { InstallHint } from '@/features/install/InstallHint';
import { SyncBanner } from '@/features/sync/SyncBanner';
import { peekPendingInvite } from '@/features/households/pendingInvite';
import { t } from '@/lib/i18n';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

export default function Home() {
  const theme = useTheme();
  const { profile } = useProfile();
  const { data: households } = useQuery<HouseholdRow>(HOUSEHOLDS_QUERY);
  useFocusEffect(
    useCallback(() => {
      // Llegó por enlace mandado://invite/CODE antes de iniciar sesión.
      if (peekPendingInvite()) router.push('/join');
    }, []),
  );

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text
          accessibilityRole="header"
          style={{ fontSize: 30, fontWeight: '700', color: theme.text }}
        >
          {t('app.name')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('profile.title')}
          onPress={() => router.push('/profile')}
          style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          {profile ? <Avatar name={profile.display_name} color={profile.avatar_color} /> : null}
        </Pressable>
      </View>

      <SyncBanner />
      <InstallHint />

      {households.length === 0 ? (
        <Text style={{ fontSize: 16, color: theme.textMuted }}>{t('home.empty')}</Text>
      ) : null}

      {households.map((h) => (
        <Pressable
          key={h.id}
          accessibilityRole="button"
          accessibilityLabel={h.name}
          onPress={() => router.push({ pathname: '/household/[id]', params: { id: h.id } })}
          style={{
            minHeight: MIN_TOUCH + 12,
            justifyContent: 'center',
            paddingHorizontal: 16,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.surface,
          }}
        >
          <Text style={{ fontSize: 18, fontWeight: '600', color: theme.text }}>{h.name}</Text>
        </Pressable>
      ))}

      <Button label={t('home.create')} onPress={() => router.push('/household/new')} />
      <Button variant="secondary" label={t('home.join')} onPress={() => router.push('/join')} />
    </Screen>
  );
}
