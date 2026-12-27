import type { TranslationKey } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

import { normalizeEmail } from './validation';

export const PASSWORD_MIN = 8;

const MESSAGES: Record<string, TranslationKey> = {
  invalid_credentials: 'auth.web.wrong',
  user_already_exists: 'auth.web.taken',
  weak_password: 'auth.web.shortPassword',
  email_address_invalid: 'auth.invalidEmail',
  over_request_rate_limit: 'auth.web.tooMany',
};

/** Entra con contraseña (app web). Devuelve el mensaje de error, o null si entró. */
export async function enter(email: string, password: string): Promise<TranslationKey | null> {
  const { error } = await supabase.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });
  return error ? (MESSAGES[error.code ?? ''] ?? 'auth.web.offline') : null;
}

/** Crea la cuenta; con `invite`, el servidor la une de una vez al hogar que invitó. */
export async function createAccount(
  email: string,
  password: string,
  invite: string,
): Promise<TranslationKey | null> {
  const { error } = await supabase.auth.signUp({
    email: normalizeEmail(email),
    password,
    options: { data: { invite } },
  });
  if (error?.code === 'signup_disabled')
    return invite ? 'auth.web.needInvite' : 'auth.web.missingInvite';
  return error ? (MESSAGES[error.code ?? ''] ?? 'auth.web.offline') : null;
}
