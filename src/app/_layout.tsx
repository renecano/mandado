import '@/lib/platform';

import { PowerSyncContext } from '@powersync/react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AccountSwitchScreen } from '@/features/auth/AccountSwitchScreen';
import { localStore } from '@/features/auth/localStore';
import { SessionProvider, useSession } from '@/features/auth/session';
import { unregisterPush } from '@/features/notifications/push';
import { SyncManager } from '@/features/sync/SyncManager';
import { t } from '@/lib/i18n';
import { powersync } from '@/lib/powersync';
import { useTheme } from '@/lib/theme';

function RootNavigator() {
  const { userId, loading, needsReauth, accountSwitch } = useSession();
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
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="invite/[code]" />
        {/* Sin sesión, cualquier ruta de la app lleva a iniciar sesión (expo-router 58.1+; el nombre de ruta evita el enlace obsoleto). */}
        <Stack.Protected guard={!!userId} redirectTo="(auth)">
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        {/* Con la sesión vencida se puede volver a entrar sin salir de la app. */}
        <Stack.Protected guard={!userId || needsReauth} redirectTo="(app)">
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
      {accountSwitch ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]}>
          <AccountSwitchScreen />
        </View>
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider localStore={localStore} onBeforeSignOut={unregisterPush}>
      <PowerSyncContext.Provider value={powersync}>
        <StatusBar style="auto" />
        <SyncManager />
        <RootNavigator />
      </PowerSyncContext.Provider>
    </SessionProvider>
  );
}
