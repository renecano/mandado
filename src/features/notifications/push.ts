import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

export type PushPermission = 'granted' | 'denied' | 'undetermined';

export type EnableResult =
  { ok: true; token: string } | { ok: false; reason: 'denied' | 'unavailable' | 'server' };

const CHANNEL_ID = 'default';

/** En Android 13+ el canal debe existir antes de pedir el token y el permiso. */
async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Avisos de la lista',
    // eslint-disable-next-line import/namespace -- exportado con `export *`, que la regla no sigue
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 100, 200],
    lightColor: '#0F766E',
  });
}

export async function getPushPermission(): Promise<PushPermission> {
  const { status } = await Notifications.getPermissionsAsync();
  if (status === Notifications.PermissionStatus.GRANTED) return 'granted';
  if (status === Notifications.PermissionStatus.DENIED) return 'denied';
  return 'undetermined';
}

async function registerToken(): Promise<EnableResult> {
  let token: string;
  try {
    // El projectId sale de app.json (extra.eas.projectId). Falla si el build no trae Firebase.
    token = (await Notifications.getExpoPushTokenAsync()).data;
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
  const { error } = await supabase.rpc('register_push_token', {
    p_token: token,
    p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
  });
  return error ? { ok: false, reason: 'server' } : { ok: true, token };
}

/** Pide permiso (si falta) y registra este teléfono para recibir avisos. */
export async function enablePush(): Promise<EnableResult> {
  await ensureChannel();
  let permission = await getPushPermission();
  if (permission === 'undetermined') {
    const asked = await Notifications.requestPermissionsAsync();
    permission = asked.granted ? 'granted' : 'denied';
  }
  if (permission !== 'granted') return { ok: false, reason: 'denied' };
  return registerToken();
}

/** Al abrir la app: si ya hay permiso, vuelve a registrar el token (puede haber cambiado). */
export async function refreshPushRegistration(): Promise<void> {
  if ((await getPushPermission()) !== 'granted') return;
  await ensureChannel();
  await registerToken();
}

/**
 * Quita este teléfono de la cuenta al cerrar sesión. Es de mejor esfuerzo: sin red el token se
 * queda hasta que otra cuenta entre en este teléfono (el servidor lo reasigna) o Expo lo dé de
 * baja.
 */
export async function unregisterPush(timeoutMs = 4000): Promise<void> {
  try {
    const work = (async () => {
      if ((await getPushPermission()) !== 'granted') return;
      const token = (await Notifications.getExpoPushTokenAsync()).data;
      await supabase.rpc('unregister_push_token', { p_token: token });
    })();
    await Promise.race([work, new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))]);
  } catch {
    /* sin red o sin Firebase: se queda registrado, ver comentario de arriba */
  }
}

/** Mientras la app está abierta los avisos se muestran como banner, sin sonido. */
export function installForegroundHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}
