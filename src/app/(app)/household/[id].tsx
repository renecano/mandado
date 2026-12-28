import { usePowerSync, useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Share, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Group, Row } from '@/components/Group';
import { Header, SectionTitle } from '@/components/Header';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { useSession } from '@/features/auth/session';
import {
  createList,
  HOUSEHOLD_QUERY,
  type HouseholdRow,
  LIST_SUMMARIES_QUERY,
  type ListSummaryRow,
  MEMBERS_QUERY,
  type MemberRow,
  softDeleteList,
} from '@/data/householdsRepo';
import { isValidName, removeMember, setMemberRole } from '@/features/households/api';
import { SyncBanner } from '@/features/sync/SyncBanner';
import { ListRow } from '@/features/households/components/ListRow';
import { InvitationCard } from '@/features/households/components/InvitationCard';
import {
  createInvitation,
  fetchInvitations,
  inviteShareMessage,
  revokeInvitation,
} from '@/features/households/invites';
import { MEASURE_ENABLED } from '@/features/measure/enabled';
import { t } from '@/lib/i18n';
import { useLoad } from '@/lib/useLoad';

const noop = () => undefined;

export default function HouseholdDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId: me } = useSession();

  const db = usePowerSync();
  const { data: householdRows } = useQuery<HouseholdRow>(HOUSEHOLD_QUERY, [id]);
  const household = { data: householdRows[0] ?? null };
  const { data: listRows } = useQuery<ListSummaryRow>(LIST_SUMMARIES_QUERY, [id]);
  const { data: memberRows } = useQuery<MemberRow>(MEMBERS_QUERY, [id]);
  // Las acciones sobre miembros son en línea; la lista se actualiza sola cuando llega el cambio.
  const members = { data: memberRows };
  const lists = { data: listRows };
  // Se vuelve a pedir cuando cambia el número de miembros (alguien entró o salió).
  const invites = useLoad(() => fetchInvitations(id), [id, memberRows.length]);
  const [newList, setNewList] = useState('');
  const [error, setError] = useState<string | null>(null);

  const myRole = members.data.find((m) => m.user_id === me)?.role;
  const isOwner = myRole === 'owner';

  async function run(action: () => Promise<void>, after: () => void) {
    try {
      await action();
      setError(null);
      after();
    } catch (e) {
      const message = e instanceof Error && /propietario|owner/i.test(e.message);
      setError(message ? t('household.lastOwner') : t('common.error'));
    }
  }

  function confirm(message: string, onConfirm: () => void) {
    Alert.alert(message, undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('household.confirm'), style: 'destructive', onPress: onConfirm },
    ]);
  }

  function memberActions(m: MemberRow) {
    if (m.user_id === me) {
      return (
        <Button
          small
          inline
          variant="danger"
          label={t('household.leave')}
          onPress={() =>
            confirm(t('household.confirmLeave', { name: household.data?.name ?? '' }), () =>
              run(
                () => removeMember(m.id),
                () => router.replace('/'),
              ),
            )
          }
        />
      );
    }
    if (!isOwner) return null;
    return (
      <>
        <Button
          small
          variant="ghost"
          label={m.role === 'owner' ? t('household.makeMember') : t('household.makeOwner')}
          onPress={() =>
            run(() => setMemberRole(m.id, m.role === 'owner' ? 'member' : 'owner'), noop)
          }
        />
        <Button
          small
          variant="danger"
          label={t('household.remove')}
          onPress={() =>
            confirm(t('household.confirmRemove', { name: m.display_name ?? '' }), () =>
              run(() => removeMember(m.id), noop),
            )
          }
        />
      </>
    );
  }

  return (
    <Screen>
      <Header title={household.data?.name ?? ''} />
      <SyncBanner />
      {error ? (
        <Text accessibilityRole="alert" tone="danger">
          {error}
        </Text>
      ) : null}

      <SectionTitle>{t('household.lists')}</SectionTitle>
      <Group>
        {lists.data.map((l) => (
          <ListRow
            key={l.id}
            list={l}
            accessibilityLabel={l.name}
            action={
              <IconButton
                icon="x"
                label={t('household.deleteList', { name: l.name })}
                onPress={() => run(() => softDeleteList(db, l.id), noop)}
              />
            }
          />
        ))}
      </Group>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <TextField
            label={t('household.newList')}
            value={newList}
            onChangeText={setNewList}
            maxLength={60}
          />
        </View>
        <Button
          variant="secondary"
          label={t('household.addList')}
          disabled={!isValidName(newList)}
          onPress={() =>
            run(
              () => createList(db, id, newList).then(() => undefined),
              () => setNewList(''),
            )
          }
        />
      </View>

      <SectionTitle>{t('household.more')}</SectionTitle>
      <Group>
        <Row
          icon="store"
          title={t('trip.button')}
          onPress={() =>
            router.push({ pathname: '/shop/[householdId]', params: { householdId: id } })
          }
        />
        <Row
          icon="receipt-text"
          title={t('receipts.open')}
          onPress={() =>
            router.push({ pathname: '/tickets/[householdId]', params: { householdId: id } })
          }
        />
        <Row
          icon="history"
          title={t('activity.open')}
          onPress={() =>
            router.push({ pathname: '/activity/[householdId]', params: { householdId: id } })
          }
        />
        {MEASURE_ENABLED ? (
          <Row
            title="Medir ida y vuelta (solo pruebas)"
            onPress={() =>
              router.push({ pathname: '/measure/[householdId]', params: { householdId: id } })
            }
          />
        ) : null}
      </Group>

      <SectionTitle>{t('household.members')}</SectionTitle>
      <Group>
        {members.data.map((m) => (
          <View key={m.id} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={m.display_name ?? '?'} color={m.avatar_color ?? '#475569'} size={40} />
              <View style={{ flex: 1 }}>
                <Text kind="item">
                  {m.display_name ?? '…'}
                  {m.user_id === me ? ` (${t('household.you')})` : ''}
                </Text>
                <Text kind="small" tone="textMuted">
                  {m.role === 'owner' ? t('household.owner') : t('household.member')}
                </Text>
              </View>
              {m.user_id === me ? memberActions(m) : null}
            </View>
            {m.user_id !== me && isOwner ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginLeft: 39 }}>
                {memberActions(m)}
              </View>
            ) : null}
          </View>
        ))}
      </Group>

      {isOwner ? (
        <>
          <SectionTitle>{t('invite.section')}</SectionTitle>
          {(invites.data ?? []).length === 0 ? (
            <Text tone="textMuted">{t('invite.none')}</Text>
          ) : null}
          {(invites.data ?? []).map((inv) => (
            <InvitationCard
              key={inv.id}
              invitation={inv}
              onShare={() =>
                void Share.share({
                  message: inviteShareMessage(household.data?.name ?? '', inv.code),
                })
              }
              onRevoke={() => run(() => revokeInvitation(inv.id), invites.reload)}
            />
          ))}
          <Button
            small
            icon="plus"
            variant="secondary"
            label={t('invite.create')}
            onPress={() => run(() => createInvitation(id).then(() => undefined), invites.reload)}
          />
        </>
      ) : null}
    </Screen>
  );
}
