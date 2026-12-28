import { phone } from '@/demo/bridge';
import { supabase } from '@/lib/supabase';

import type { EnableResult, PushPermission } from './push';

// En la demo los avisos llegan por la página (PushSetup.demo.tsx) con el mismo registro de tokens.
const TOKEN = `ExponentPushToken[demo-${phone}]`;

export const getPushPermission = async (): Promise<PushPermission> => 'granted';

export async function enablePush(): Promise<EnableResult> {
  const { error } = await supabase.rpc('register_push_token', {
    p_token: TOKEN,
    p_platform: 'android',
  });
  return error ? { ok: false, reason: 'server' } : { ok: true, token: TOKEN };
}

export async function refreshPushRegistration(): Promise<void> {
  await enablePush();
}

export async function unregisterPush(): Promise<void> {
  await supabase.rpc('unregister_push_token', { p_token: TOKEN });
}

export function installForegroundHandler(): void {}
