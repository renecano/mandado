import { Redirect, useLocalSearchParams } from 'expo-router';

import { useSession } from '@/features/auth/session';
import { normalizeCode } from '@/features/households/invites';
import { setPendingInvite } from '@/features/households/pendingInvite';

/** Destino de mandado://invite/CODE. Aceptar requiere sesión: se guarda el código y se continúa. */
export default function InviteLink() {
  const { code = '' } = useLocalSearchParams<{ code: string }>();
  const { session } = useSession();
  setPendingInvite(normalizeCode(code));
  return <Redirect href={session ? '/join' : '/sign-in'} />;
}
