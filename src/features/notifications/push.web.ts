import type { EnableResult, PushPermission } from './push';

// La app web no manda avisos (ADR 0013). El resto de la app no necesita saberlo.
export const getPushPermission = async (): Promise<PushPermission> => 'undetermined';
export const enablePush = async (): Promise<EnableResult> => ({ ok: false, reason: 'unavailable' });
export const refreshPushRegistration = async (): Promise<void> => undefined;
export const unregisterPush = async (): Promise<void> => undefined;
export function installForegroundHandler(): void {}
