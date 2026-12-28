import { View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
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
    <View
      style={{
        gap: 6,
        padding: 16,
        borderRadius: 18,
        backgroundColor: active ? theme.surface : 'transparent',
        borderWidth: active ? 0 : 1,
        borderColor: theme.border,
      }}
    >
      <Text
        accessibilityLabel={t('invite.code', { code: invitation.code.split('').join(' ') })}
        kind="title"
        style={{
          fontSize: active ? 34 : 20,
          lineHeight: active ? 40 : 26,
          letterSpacing: active ? 6 : 3,
          color: active ? theme.primary : theme.textMuted,
        }}
      >
        {invitation.code}
      </Text>
      <Text kind="small" tone="textMuted">
        {active
          ? t('invite.expires', { date: shortDate(invitation.expires_at) })
          : t(state === 'revoked' ? 'invite.revoked' : 'invite.expired')}
      </Text>

      <Text kind="small" tone="textMuted">
        {t(invitation.uses.length > 0 ? 'invite.usedBy' : 'invite.noUses')}
      </Text>
      {invitation.uses.map((use) => (
        <View key={use.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={use.name} color={use.color} size={28} />
          <Text kind="small" style={{ flex: 1 }}>
            {t(use.isMember ? 'invite.use' : 'invite.useLeft', {
              name: use.name,
              date: shortDate(use.joinedAt),
            })}
          </Text>
        </View>
      ))}

      {active ? (
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <Button small icon="share" label={t('invite.share')} onPress={onShare} />
          <Button small variant="danger" label={t('invite.revoke')} onPress={onRevoke} />
        </View>
      ) : null}
    </View>
  );
}
