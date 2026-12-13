import { Redirect, useLocalSearchParams } from 'expo-router';

import { useSession } from '@/features/auth/sessionContext';
import { normalizeCode } from '@/features/households/invites';
import { setPendingInvite } from '@/features/households/pendingInvite';

/** Destino de mandado://invite/CODE. Aceptar requiere sesión: se guarda el código y se continúa. */
export default function InviteLink() {
  const { code = '' } = useLocalSearchParams<{ code: string }>();
  const { userId, needsReauth } = useSession();
  setPendingInvite(normalizeCode(code));
  return <Redirect href={userId && !needsReauth ? '/join' : '/sign-in'} />;
}
