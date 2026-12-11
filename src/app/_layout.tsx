import { PowerSyncContext } from '@powersync/react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';

import { SessionProvider, useSession } from '@/features/auth/session';
import { SyncManager } from '@/features/sync/SyncManager';
import { t } from '@/lib/i18n';
import { powersync } from '@/lib/powersync';
import { useTheme } from '@/lib/theme';

function RootNavigator() {
  const { userId, loading } = useSession();
  const theme = useTheme();

  if (loading) {
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
        accessibilityLabel={t('common.loading')}
      >
        <ActivityIndicator color={theme.primary} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="invite/[code]" />
      <Stack.Protected guard={!userId}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={!!userId}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <PowerSyncContext.Provider value={powersync}>
        <StatusBar style="auto" />
        <SyncManager />
        <RootNavigator />
      </PowerSyncContext.Provider>
    </SessionProvider>
  );
}
