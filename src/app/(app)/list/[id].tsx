import { usePowerSync, useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Alert, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Empty } from '@/components/Empty';
import { Header } from '@/components/Header';
import { ListCell } from '@/components/ListCell';
import { Text } from '@/components/Text';
import { WeaveProgress } from '@/components/Weave';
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
import { CategoryHeader } from '@/features/items/components/CategoryHeader';
import { ItemRowView } from '@/features/items/components/ItemRowView';
import { formatQuantity } from '@/features/items/format';
import { buildSections } from '@/features/items/grouping';
import { UNIT_LABELS } from '@/features/items/model';
import { useUndo } from '@/features/undo/UndoProvider';
import { t } from '@/lib/i18n';
import { COLUMN, useTheme } from '@/lib/theme';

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
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  const boughtCount = sections.find((s) => s.category === 'bought')?.items.length ?? 0;
  const progress =
    boughtCount === total
      ? t('list.allBought')
      : t('list.progress', { bought: boughtCount, total });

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
      <View style={{ ...COLUMN, paddingHorizontal: 20, paddingBottom: 12, gap: 12 }}>
        <Header title={list?.name ?? ''} />
        {total > 0 ? (
          <View style={{ gap: 6 }}>
            <WeaveProgress value={boughtCount / total} label={progress} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text kind="label" style={{ flexShrink: 1 }}>
                {progress}
              </Text>
              <SyncBanner />
            </View>
          </View>
        ) : (
          <SyncBanner />
        )}
        <AddItemBar onSubmit={add} />
      </View>

      <SectionList
        sections={sections.map((s) => ({ ...s, data: s.items }))}
        keyExtractor={(i) => i.id}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{
          ...COLUMN,
          paddingHorizontal: 20,
          paddingBottom: insets.bottom + 32,
        }}
        ListHeaderComponent={
          list ? (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 }}>
                <Button
                  small
                  variant="secondary"
                  icon="store"
                  label={t('trip.button')}
                  onPress={() =>
                    router.push({
                      pathname: '/shop/[householdId]',
                      params: { householdId: list.household_id },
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
                      params: { householdId: list.household_id },
                    })
                  }
                />
              </View>
              <ActiveTripsBanner householdId={list.household_id} userId={userId} />
              <RestockSuggestions householdId={list.household_id} listId={listId} userId={userId} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={<Empty>{t('list.empty')}</Empty>}
        renderSectionHeader={({ section }) => (
          <CategoryHeader category={section.category} count={section.data.length} />
        )}
        renderItem={({ item, index, section }) => (
          <ListCell first={index === 0} last={index === section.data.length - 1}>
            <ItemRowView
              item={item}
              onToggle={(it) => void setBought(db, it.id, it.status !== 'bought', userId)}
              onEdit={(it) => router.push({ pathname: '/item/[id]', params: { id: it.id } })}
              onComments={(it) =>
                router.push({ pathname: '/comments/[itemId]', params: { itemId: it.id } })
              }
            />
          </ListCell>
        )}
        ListFooterComponent={
          boughtCount > 0 ? (
            <View style={{ alignItems: 'center', paddingTop: 8 }}>
              <Button
                small
                variant="ghost"
                label={t('list.clearBought', { count: boughtCount })}
                onPress={() => void clear()}
              />
            </View>
          ) : undefined
        }
      />
    </View>
  );
}
