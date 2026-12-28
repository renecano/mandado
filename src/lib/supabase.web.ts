import { createClient } from '@supabase/supabase-js';

export const isSupabaseConfigured = true;

/** El servidor de la app web (server/) está en el mismo dominio y habla lo que supabase-js espera. */
export const supabase = createClient(window.location.origin, 'web', {
  auth: {
    storageKey: 'mandado.session',
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
