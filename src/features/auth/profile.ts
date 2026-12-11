import { useQuery } from '@powersync/react';

import { PROFILE_QUERY, type ProfileRow } from '@/data/householdsRepo';

import { useSession } from './session';

export type Profile = ProfileRow;

/** Perfil propio, leído de la base local (funciona sin conexión). */
export function useProfile(): { profile: Profile | null } {
  const { userId } = useSession();
  const { data } = useQuery<ProfileRow>(PROFILE_QUERY, [userId ?? '']);
  return { profile: data[0] ?? null };
}
