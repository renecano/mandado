import { useQuery } from '@powersync/react';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Empty } from '@/components/Empty';
import { Group } from '@/components/Group';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { useProfile } from '@/features/auth/profile';
import {
  HOUSEHOLDS_QUERY,
  type HouseholdRow,
  LIST_SUMMARIES_QUERY,
  type ListSummaryRow,
  MEMBERS_QUERY,
  type MemberRow,
} from '@/data/householdsRepo';
import { ListRow } from '@/features/households/components/ListRow';
import { InstallHint } from '@/features/install/InstallHint';
import { SyncBanner } from '@/features/sync/SyncBanner';
import { peekPendingInvite } from '@/features/households/pendingInvite';
import { t } from '@/lib/i18n';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

const FACES = 4;

/** Un hogar con sus listas a la mano: la lista del súper queda a un toque del inicio. */
function Household({ household }: { household: HouseholdRow }) {
  const theme = useTheme();
  const { data: lists } = useQuery<ListSummaryRow>(LIST_SUMMARIES_QUERY, [household.id]);
  const { data: members } = useQuery<MemberRow>(MEMBERS_QUERY, [household.id]);
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={household.name}
        onPress={() => router.push({ pathname: '/household/[id]', params: { id: household.id } })}
        style={({ pressed }) => ({
          minHeight: MIN_TOUCH,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Text kind="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
          {household.name}
        </Text>
        <Icon name="chevron-right" color={theme.textMuted} size={18} />
        <View style={{ flex: 1 }} />
        {members.slice(0, FACES).map((m, i) => (
          <View
            key={m.id}
            style={{
              marginLeft: i === 0 ? 0 : -12,
              borderRadius: 16,
              borderWidth: 2,
              borderColor: theme.background,
            }}
          >
            <Avatar name={m.display_name ?? '?'} color={m.avatar_color ?? '#475569'} size={28} />
          </View>
        ))}
      </Pressable>
      <Group>
        {lists.map((l) => (
          <ListRow
            key={l.id}
            large
            list={l}
            accessibilityLabel={t('home.listLabel', { name: l.name, count: l.pending })}
          />
        ))}
      </Group>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, marginTop: 4 }}>
        <Button
          small
          variant="secondary"
          icon="store"
          label={t('trip.button')}
          onPress={() =>
            router.push({
              pathname: '/shop/[householdId]',
              params: { householdId: household.id },
            })
          }
        />
        <Button
          small
          variant="secondary"
          icon="scan-line"
          label={t('receipts.scan')}
          onPress={() =>
            router.push({
              pathname: '/tickets/[householdId]',
              params: { householdId: household.id },
            })
          }
        />
      </View>
    </View>
  );
}

export default function Home() {
  const { profile } = useProfile();
  const { data: households } = useQuery<HouseholdRow>(HOUSEHOLDS_QUERY);
  useFocusEffect(
    useCallback(() => {
      // Llegó por enlace mandado://invite/CODE antes de iniciar sesión.
      if (peekPendingInvite()) router.push('/join');
    }, []),
  );
  const empty = households.length === 0;

  return (
    <Screen cover>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
          <Text accessibilityRole="header" kind="title" style={{ fontSize: 38, lineHeight: 44 }}>
            {t('app.name')}
          </Text>
          <SyncBanner />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('profile.title')}
          onPress={() => router.push('/profile')}
          style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          {profile ? <Avatar name={profile.display_name} color={profile.avatar_color} /> : null}
        </Pressable>
      </View>

      {empty ? <Empty>{t('home.empty')}</Empty> : null}
      {households.map((h) => (
        <Household key={h.id} household={h} />
      ))}

      {empty ? (
        <>
          <Button label={t('home.create')} onPress={() => router.push('/household/new')} />
          <Button variant="ghost" label={t('home.join')} onPress={() => router.push('/join')} />
        </>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginLeft: -13 }}>
          <Button
            small
            variant="ghost"
            icon="house-plus"
            label={t('home.create')}
            onPress={() => router.push('/household/new')}
          />
          <Button
            small
            variant="ghost"
            icon="key-round"
            label={t('home.join')}
            onPress={() => router.push('/join')}
          />
        </View>
      )}
      <InstallHint />
    </Screen>
  );
}
