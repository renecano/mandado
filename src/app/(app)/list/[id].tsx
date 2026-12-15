import { usePowerSync, useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Alert, Pressable, SectionList, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { findDuplicate } from '@/data/duplicates';
import {
  addItem,
  clearBought,
  incrementQuantity,
  ITEMS_QUERY,
  type ItemRow,
  restoreItem,
  setBought,
} from '@/data/itemsRepo';
import { useSession } from '@/features/auth/session';
import { RestockSuggestions } from '@/features/restock/components/RestockSuggestions';
import { ActiveTripsBanner } from '@/features/stores/components/ActiveTripsBanner';
import { SyncBanner } from '@/features/sync/SyncBanner';
import { AddItemBar, type NewItemInput } from '@/features/items/components/AddItemBar';
import { ItemRowView } from '@/features/items/components/ItemRowView';
import { formatQuantity } from '@/features/items/format';
import { buildSections } from '@/features/items/grouping';
import { CATEGORY_LABELS, UNIT_LABELS } from '@/features/items/model';
import { useUndo } from '@/features/undo/UndoProvider';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

export default function ListScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const db = usePowerSync();
  const showUndo = useUndo();
  const { userId: sessionUser } = useSession();
  const userId = sessionUser ?? '';
  const { id: listId } = useLocalSearchParams<{ id: string }>();

  const { data: rows } = useQuery<ItemRow>(ITEMS_QUERY, [listId]);
  const { data: lists } = useQuery<{ name: string; household_id: string }>(
    'SELECT name, household_id FROM lists WHERE id = ?',
    [listId],
  );
  const list = lists[0];
  const sections = useMemo(() => buildSections(rows), [rows]);
  const boughtCount = rows.filter((r) => r.status === 'bought').length;

  async function add(input: NewItemInput) {
    if (!list) return;
    const dup = findDuplicate(input.name, rows);
    if (dup) {
      Alert.alert(
        t('list.dupTitle', { name: dup.name }),
        t('list.dupMessage', {
          qty: formatQuantity(dup.quantity),
          unit: UNIT_LABELS[dup.unit],
          add: 1,
        }),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('list.dupSeparate'),
            onPress: () => void insert(input),
          },
          {
            text: t('list.dupSum'),
            onPress: () => void incrementQuantity(db, dup.id, 1),
          },
        ],
      );
      return;
    }
    await insert(input);
  }

  async function clear() {
    const ids = await clearBought(db, listId);
    if (ids.length === 0) return;
    showUndo({
      message: t('undo.cleared', { count: ids.length }),
      onUndo: async () => {
        for (const itemId of ids) await restoreItem(db, itemId);
      },
    });
  }

  async function insert(input: NewItemInput) {
    if (!list) return;
    await addItem(db, {
      listId,
      householdId: list.household_id,
      userId,
      name: input.name,
      unit: input.unit,
      category: input.category,
    });
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + 12 }}>
      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('household.back')}
            onPress={() => goBack()}
            style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' }}
          >
            <Text style={{ fontSize: 28, color: theme.text }}>‹</Text>
          </Pressable>
          <Text
            accessibilityRole="header"
            style={{ flex: 1, fontSize: 26, fontWeight: '700', color: theme.text }}
            numberOfLines={1}
          >
            {list?.name ?? ''}
          </Text>
        </View>
        <SyncBanner />
        {list ? <ActiveTripsBanner householdId={list.household_id} userId={userId} /> : null}
        <AddItemBar onSubmit={add} />
        {list ? (
          <RestockSuggestions householdId={list.household_id} listId={listId} userId={userId} />
        ) : null}
        {list ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button
                variant="secondary"
                label={t('trip.button')}
                onPress={() =>
                  router.push({
                    pathname: '/shop/[householdId]',
                    params: { householdId: list.household_id },
                  })
                }
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                variant="secondary"
                label={t('receipts.scan')}
                onPress={() =>
                  router.push({
                    pathname: '/tickets/[householdId]',
                    params: { householdId: list.household_id },
                  })
                }
              />
            </View>
          </View>
        ) : null}
      </View>

      <SectionList
        sections={sections.map((s) => ({ ...s, data: s.items }))}
        keyExtractor={(i) => i.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
        ListEmptyComponent={
          <Text style={{ color: theme.textMuted, fontSize: 16, marginTop: 24 }}>
            {t('list.empty')}
          </Text>
        }
        renderSectionHeader={({ section }) => (
          <Text
            accessibilityRole="header"
            style={{
              fontSize: 14,
              fontWeight: '700',
              textTransform: 'uppercase',
              color: theme.textMuted,
              backgroundColor: theme.background,
              paddingTop: 16,
              paddingBottom: 4,
            }}
          >
            {section.category === 'bought' ? t('list.bought') : CATEGORY_LABELS[section.category]}
          </Text>
        )}
        renderItem={({ item }) => (
          <ItemRowView
            item={item}
            onToggle={(it) => void setBought(db, it.id, it.status !== 'bought', userId)}
            onEdit={(it) => router.push({ pathname: '/item/[id]', params: { id: it.id } })}
            onComments={(it) =>
              router.push({ pathname: '/comments/[itemId]', params: { itemId: it.id } })
            }
          />
        )}
        ListFooterComponent={
          boughtCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('list.clearBought', { count: boughtCount })}
              onPress={() => void clear()}
              style={{
                minHeight: MIN_TOUCH + 4,
                marginTop: 16,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: theme.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: theme.primary, fontSize: 17, fontWeight: '600' }}>
                {t('list.clearBought', { count: boughtCount })}
              </Text>
            </Pressable>
          ) : undefined
        }
      />
    </View>
  );
}
