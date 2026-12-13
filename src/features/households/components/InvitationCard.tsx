import { Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { t } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

import { type InvitationRecord, invitationState } from '../invites';

type Props = {
  invitation: InvitationRecord;
  onShare: () => void;
  onRevoke: () => void;
};

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });

/** Una invitación vista por el owner, con quién entró usándola. */
export function InvitationCard({ invitation, onShare, onRevoke }: Props) {
  const theme = useTheme();
  const state = invitationState(invitation);
  const active = state === 'active';
  return (
    <View style={{ gap: 8 }}>
      <Text
        accessibilityLabel={t('invite.code', { code: invitation.code.split('').join(' ') })}
        style={{
          fontSize: active ? 32 : 20,
          fontWeight: '700',
          letterSpacing: active ? 6 : 3,
          color: active ? theme.text : theme.textMuted,
        }}
      >
        {invitation.code}
      </Text>
      <Text style={{ color: theme.textMuted }}>
        {active
          ? t('invite.expires', { date: shortDate(invitation.expires_at) })
          : t(state === 'revoked' ? 'invite.revoked' : 'invite.expired')}
      </Text>

      <Text style={{ color: theme.textMuted }}>
        {t(invitation.uses.length > 0 ? 'invite.usedBy' : 'invite.noUses')}
      </Text>
      {invitation.uses.map((use) => (
        <View key={use.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={use.name} color={use.color} size={32} />
          <Text style={{ flex: 1, fontSize: 15, color: theme.text }}>
            {t(use.isMember ? 'invite.use' : 'invite.useLeft', {
              name: use.name,
              date: shortDate(use.joinedAt),
            })}
          </Text>
        </View>
      ))}

      {active ? (
        <>
          <Button label={t('invite.share')} onPress={onShare} />
          <Button variant="secondary" label={t('invite.revoke')} onPress={onRevoke} />
        </>
      ) : null}
    </View>
  );
}
