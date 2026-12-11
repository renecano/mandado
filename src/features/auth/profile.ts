import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

import { useSession } from './session';

export type Profile = { id: string; display_name: string; avatar_color: string };

export async function updateProfile(
  userId: string,
  patch: Partial<Pick<Profile, 'display_name' | 'avatar_color'>>,
): Promise<boolean> {
  const { error } = await supabase.from('profiles').update(patch).eq('id', userId);
  return !error;
}

export function useProfile() {
  const { session } = useSession();
  const userId = session?.user.id;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    supabase
      .from('profiles')
      .select('id, display_name, avatar_color')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data) setProfile(data);
      });
    return () => {
      active = false;
    };
  }, [userId, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { profile, reload };
}
