import { usePowerSync } from '@powersync/react';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { useEffect, useRef } from 'react';

import { hrefForNotification } from '@/features/notifications/routing';
import { installForegroundHandler, refreshPushRegistration } from '@/features/notifications/push';
import { UndoProvider } from '@/features/undo/UndoProvider';

// Al entrar por un enlace directo, el inicio queda debajo y se puede volver a él.
export const unstable_settings = { anchor: 'index' };

/** Registra el teléfono para avisos y abre la pantalla correcta al tocar uno. */
function PushSetup() {
  const db = usePowerSync();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    installForegroundHandler();
    refreshPushRegistration().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = response.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    hrefForNotification(db, response.notification.request.content.data)
      .then((href) => {
        if (href) router.push(href);
      })
      .catch(() => undefined);
  }, [response, db]);

  return null;
}

export default function AppLayout() {
  return (
    <UndoProvider>
      <PushSetup />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
      </Stack>
    </UndoProvider>
  );
}
