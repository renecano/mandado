import { supabase } from '@/lib/supabase';

import { normalizeEmail } from './validation';

export type OtpResult = { ok: true } | { ok: false; message: string };

export async function requestOtp(email: string): Promise<OtpResult> {
  const { error } = await supabase.auth.signInWithOtp({
    email: normalizeEmail(email),
    options: { shouldCreateUser: true },
  });
  return error ? { ok: false, message: error.message } : { ok: true };
}

export async function confirmOtp(email: string, token: string): Promise<OtpResult> {
  const { error } = await supabase.auth.verifyOtp({
    email: normalizeEmail(email),
    token,
    type: 'email',
  });
  return error ? { ok: false, message: error.message } : { ok: true };
}
