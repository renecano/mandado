import '@/lib/platform';

import { PowerSyncContext } from '@powersync/react';
import { useFonts } from 'expo-font';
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
import { FONTS, useTheme } from '@/lib/theme';

const FONT_FILES = {
  [FONTS.title]: require('../../assets/fonts/Sansita_800ExtraBold.ttf'),
  [FONTS.heading]: require('../../assets/fonts/Sansita_700Bold.ttf'),
  [FONTS.body]: require('../../assets/fonts/Asap_400Regular.ttf'),
  [FONTS.medium]: require('../../assets/fonts/Asap_500Medium.ttf'),
  [FONTS.strong]: require('../../assets/fonts/Asap_600SemiBold.ttf'),
};

function RootNavigator() {
  const { userId, loading, needsReauth, accountSwitch } = useSession();
  const theme = useTheme();

  // Si una fuente falla se usa la del sistema: nunca impide abrir la app.
  const [fontsLoaded, fontsError] = useFonts(FONT_FILES);

  if (loading || !(fontsLoaded || fontsError)) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.background,
        }}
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
