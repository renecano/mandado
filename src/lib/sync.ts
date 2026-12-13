import type { Authenticator } from '@powersync/common';

import { SYNC_OPTIONS } from '@/data/syncOptions';
import { createUploader } from '@/data/upload';
import { loadDbOwner } from '@/features/auth/lastUser';

import { powersync } from './powersync';
import { supabase } from './supabase';

export const POWERSYNC_URL = process.env.EXPO_PUBLIC_POWERSYNC_URL ?? '';

/** Token de la sesión, solo si es de quien posee la base local. */
async function ownerToken(): Promise<string | null> {
  const [{ data }, owner] = await Promise.all([supabase.auth.getSession(), loadDbOwner()]);
  return data.session && data.session.user.id === owner ? data.session.access_token : null;
}

/** Entrega el JWT vigente de Supabase; PowerSync lo valida con la llave pública de Supabase. */
export const authenticator: Authenticator = {
  async resolveCredentials() {
    const token = await ownerToken();
    if (!token) throw new Error('Sin sesión: no se puede sincronizar');
    return token;
  },
};

const uploader = createUploader(
  supabase,
  (d) => {
    // Un cambio rechazado por el servidor (RLS, regla de negocio) no debe bloquear la cola.
    console.warn(`[sync] cambio descartado en ${d.entry.table}/${d.entry.id}: ${d.reason}`);
  },
  async () => (await ownerToken()) !== null,
);

export async function connectSync(): Promise<void> {
  if (!POWERSYNC_URL) return;
  await powersync.connect({
    ...SYNC_OPTIONS,
    powerSyncEndpoint: POWERSYNC_URL,
    authenticator,
    upload: uploader,
  });
}
