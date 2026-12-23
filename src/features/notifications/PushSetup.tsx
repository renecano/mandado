import { usePowerSync } from '@powersync/react';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { installForegroundHandler, refreshPushRegistration } from './push';
import { hrefForNotification } from './routing';

/** Registra el teléfono para avisos y abre la pantalla correcta al tocar uno. */
export function PushSetup() {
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
