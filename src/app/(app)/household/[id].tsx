import { usePowerSync, useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Share, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { useSession } from '@/features/auth/session';
import {
  createList,
  HOUSEHOLD_QUERY,
  type HouseholdRow,
  LISTS_QUERY,
  type ListRow,
  MEMBERS_QUERY,
  type MemberRow,
  softDeleteList,
} from '@/data/householdsRepo';
import { isValidName, removeMember, setMemberRole } from '@/features/households/api';
import { SyncBanner } from '@/features/sync/SyncBanner';
import { InvitationCard } from '@/features/households/components/InvitationCard';
import {
  createInvitation,
  fetchInvitations,
  inviteShareMessage,
  revokeInvitation,
} from '@/features/households/invites';
import { MEASURE_ENABLED } from '@/features/measure/enabled';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';
import { useLoad } from '@/lib/useLoad';

const noop = () => undefined;

export default function HouseholdDetail() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId: me } = useSession();

  const db = usePowerSync();
  const { data: householdRows } = useQuery<HouseholdRow>(HOUSEHOLD_QUERY, [id]);
  const household = { data: householdRows[0] ?? null };
  const { data: listRows } = useQuery<ListRow>(LISTS_QUERY, [id]);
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
          variant="secondary"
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
      <View style={{ gap: 8 }}>
        <Button
          variant="secondary"
          label={m.role === 'owner' ? t('household.makeMember') : t('household.makeOwner')}
          onPress={() =>
            run(() => setMemberRole(m.id, m.role === 'owner' ? 'member' : 'owner'), noop)
          }
        />
        <Button
          variant="danger"
          label={t('household.remove')}
          onPress={() =>
            confirm(t('household.confirmRemove', { name: m.display_name ?? '' }), () =>
              run(() => removeMember(m.id), noop),
            )
          }
        />
      </View>
    );
  }

  return (
    <Screen>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 30, fontWeight: '700', color: theme.text }}
      >
        {household.data?.name ?? ''}
      </Text>
      <SyncBanner />
      {error ? (
        <Text accessibilityRole="alert" style={{ color: theme.danger }}>
          {error}
        </Text>
      ) : null}

      <Button
        variant="secondary"
        label={t('trip.button')}
        onPress={() =>
          router.push({ pathname: '/shop/[householdId]', params: { householdId: id } })
        }
      />
      <Button
        variant="secondary"
        label={t('receipts.open')}
        onPress={() =>
          router.push({ pathname: '/tickets/[householdId]', params: { householdId: id } })
        }
      />
      <Button
        variant="secondary"
        label={t('activity.open')}
        onPress={() =>
          router.push({ pathname: '/activity/[householdId]', params: { householdId: id } })
        }
      />
      {MEASURE_ENABLED ? (
        <Button
          variant="secondary"
          label="Medir ida y vuelta (solo pruebas)"
          onPress={() =>
            router.push({ pathname: '/measure/[householdId]', params: { householdId: id } })
          }
        />
      ) : null}

      <Text
        accessibilityRole="header"
        style={{ fontSize: 20, fontWeight: '600', color: theme.text }}
      >
        {t('household.lists')}
      </Text>
      {lists.data.map((l) => (
        <View
          key={l.id}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={l.name}
            onPress={() => router.push({ pathname: '/list/[id]', params: { id: l.id } })}
            style={{ flex: 1, minHeight: MIN_TOUCH, justifyContent: 'center' }}
          >
            <Text style={{ fontSize: 18, color: theme.text }}>{l.name}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('household.deleteList', { name: l.name })}
            onPress={() => run(() => softDeleteList(db, l.id), noop)}
            style={{
              minWidth: MIN_TOUCH,
              minHeight: MIN_TOUCH,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 20, color: theme.danger }}>✕</Text>
          </Pressable>
        </View>
      ))}
      <TextField
        label={t('household.newList')}
        value={newList}
        onChangeText={setNewList}
        maxLength={60}
      />
      <Button
        label={t('household.addList')}
        disabled={!isValidName(newList)}
        onPress={() =>
          run(
            () => createList(db, id, newList).then(() => undefined),
            () => setNewList(''),
          )
        }
      />

      <Text
        accessibilityRole="header"
        style={{ fontSize: 20, fontWeight: '600', color: theme.text }}
      >
        {t('household.members')}
      </Text>
      {members.data.map((m) => (
        <View key={m.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={m.display_name ?? '?'} color={m.avatar_color ?? '#475569'} />
            <View>
              <Text style={{ fontSize: 17, color: theme.text }}>
                {m.display_name ?? '…'}
                {m.user_id === me ? ` (${t('household.you')})` : ''}
              </Text>
              <Text style={{ fontSize: 14, color: theme.textMuted }}>
                {m.role === 'owner' ? t('household.owner') : t('household.member')}
              </Text>
            </View>
          </View>
          {memberActions(m)}
        </View>
      ))}

      {isOwner ? (
        <>
          <Text
            accessibilityRole="header"
            style={{ fontSize: 20, fontWeight: '600', color: theme.text }}
          >
            {t('invite.section')}
          </Text>
          {(invites.data ?? []).length === 0 ? (
            <Text style={{ color: theme.textMuted }}>{t('invite.none')}</Text>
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
            variant="secondary"
            label={t('invite.create')}
            onPress={() => run(() => createInvitation(id).then(() => undefined), invites.reload)}
          />
        </>
      ) : null}

      <Button variant="secondary" label={t('household.back')} onPress={() => goBack()} />
    </Screen>
  );
}
