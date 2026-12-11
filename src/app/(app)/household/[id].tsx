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
  deleteList,
  fetchHousehold,
  fetchLists,
  fetchMembers,
  isValidName,
  removeMember,
  setMemberRole,
  type Member,
} from '@/features/households/api';
import {
  createInvitation,
  fetchActiveInvitations,
  inviteShareMessage,
  revokeInvitation,
} from '@/features/households/invites';
import { t } from '@/lib/i18n';
import { MIN_TOUCH, useTheme } from '@/lib/theme';
import { useLoad } from '@/lib/useLoad';

export default function HouseholdDetail() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useSession();
  const me = session?.user.id;

  const household = useLoad(() => fetchHousehold(id), [id]);
  const lists = useLoad(() => fetchLists(id), [id]);
  const members = useLoad(() => fetchMembers(id), [id]);
  const invites = useLoad(() => fetchActiveInvitations(id), [id]);
  const [newList, setNewList] = useState('');
  const [error, setError] = useState<string | null>(null);

  const myRole = members.data?.find((m) => m.user_id === me)?.role;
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

  function memberActions(m: Member) {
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
            run(() => setMemberRole(m.id, m.role === 'owner' ? 'member' : 'owner'), members.reload)
          }
        />
        <Button
          variant="danger"
          label={t('household.remove')}
          onPress={() =>
            confirm(t('household.confirmRemove', { name: m.display_name }), () =>
              run(() => removeMember(m.id), members.reload),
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
      {error ? (
        <Text accessibilityRole="alert" style={{ color: theme.danger }}>
          {error}
        </Text>
      ) : null}

      <Text
        accessibilityRole="header"
        style={{ fontSize: 20, fontWeight: '600', color: theme.text }}
      >
        {t('household.lists')}
      </Text>
      {(lists.data ?? []).map((l) => (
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
            onPress={() => run(() => deleteList(l.id), lists.reload)}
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
            () => createList(id, newList),
            () => {
              setNewList('');
              lists.reload();
            },
          )
        }
      />

      <Text
        accessibilityRole="header"
        style={{ fontSize: 20, fontWeight: '600', color: theme.text }}
      >
        {t('household.members')}
      </Text>
      {(members.data ?? []).map((m) => (
        <View key={m.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={m.display_name} color={m.avatar_color} />
            <View>
              <Text style={{ fontSize: 17, color: theme.text }}>
                {m.display_name}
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
            <View key={inv.id} style={{ gap: 8 }}>
              <Text
                accessibilityLabel={t('invite.code', { code: inv.code.split('').join(' ') })}
                style={{ fontSize: 32, fontWeight: '700', letterSpacing: 6, color: theme.text }}
              >
                {inv.code}
              </Text>
              <Text style={{ color: theme.textMuted }}>
                {t('invite.expires', {
                  date: new Date(inv.expires_at).toLocaleDateString('es-MX', {
                    day: 'numeric',
                    month: 'long',
                  }),
                })}
              </Text>
              <Button
                label={t('invite.share')}
                onPress={() =>
                  void Share.share({
                    message: inviteShareMessage(household.data?.name ?? '', inv.code),
                  })
                }
              />
              <Button
                variant="secondary"
                label={t('invite.revoke')}
                onPress={() => run(() => revokeInvitation(inv.id), invites.reload)}
              />
            </View>
          ))}
          <Button
            variant="secondary"
            label={t('invite.create')}
            onPress={() => run(() => createInvitation(id).then(() => undefined), invites.reload)}
          />
        </>
      ) : null}

      <Button variant="secondary" label={t('household.back')} onPress={() => router.back()} />
    </Screen>
  );
}
