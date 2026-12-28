import { usePowerSync, useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/Text';
import { Header } from '@/components/Header';
import { Button } from '@/components/Button';
import { CheckBox } from '@/components/CheckBox';
import { Empty } from '@/components/Empty';
import { ListCell } from '@/components/ListCell';
import { Weave } from '@/components/Weave';
import { setBought } from '@/data/itemsRepo';
import {
  ACTIVE_TRIPS_QUERY,
  type ActiveTrip,
  activeTripsSince,
  startTrip,
  STORE_SHOPPING_QUERY,
  type StoreShoppingRow,
} from '@/data/storesRepo';
import { useSession } from '@/features/auth/session';
import { CategoryHeader } from '@/features/items/components/CategoryHeader';
import { formatAmount } from '@/features/items/format';
import { CATEGORIES, type Unit } from '@/features/items/model';
import { ActiveTripsBanner } from '@/features/stores/components/ActiveTripsBanner';
import {
  estimateTotal,
  formatMxn,
  isStalePrice,
  localDate,
  priceAge,
} from '@/features/stores/model';
import { t } from '@/lib/i18n';
import { COLUMN, MIN_TOUCH, useTheme } from '@/lib/theme';

export default function StoreTripScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const db = usePowerSync();
  const { userId } = useSession();
  const { householdId, storeId } = useLocalSearchParams<{ householdId: string; storeId: string }>();
  const { data: stores } = useQuery<{ name: string }>('SELECT name FROM stores WHERE id = ?', [
    storeId,
  ]);
  const storeName = stores[0]?.name ?? '';
  const { data: rows } = useQuery<StoreShoppingRow>(STORE_SHOPPING_QUERY, [storeId, householdId]);
  const [since] = useState(() => activeTripsSince());
  const { data: trips } = useQuery<ActiveTrip>(ACTIVE_TRIPS_QUERY, [householdId, since]);
  const [notified, setNotified] = useState(false);
  const today = localDate();

  const myTrip = trips.find((trip) => trip.user_id === userId && trip.store_id === storeId);
  const totals = useMemo(() => estimateTotal(rows), [rows]);
  const sections = useMemo(
    () =>
      CATEGORIES.map((category) => ({
        category,
        data: rows.filter((r) => r.category === category),
      })).filter((s) => s.data.length > 0),
    [rows],
  );

  async function announce() {
    if (!userId) return;
    await startTrip(db, { householdId, storeId, userId });
    setNotified(true);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + 12 }}>
      <View style={{ ...COLUMN, paddingHorizontal: 20, paddingBottom: 4, gap: 12 }}>
        <Header title={t('trip.heading', { store: storeName })} />

        <View
          accessibilityRole="summary"
          style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: theme.surface }}
        >
          <Weave height={10} cell={2.5} />
          <View style={{ padding: 16, gap: 2 }}>
            <Text kind="label" tone="textMuted">
              {t('trip.total')}
            </Text>
            <Text
              kind="title"
              style={{ fontSize: 38, lineHeight: 44, fontVariant: ['tabular-nums'] }}
            >
              {formatMxn(totals.total)}
            </Text>
            <Text kind="small" tone="textMuted">
              {t('trip.totalNote', { priced: totals.priced })}
              {totals.unpriced > 0
                ? ` ${t('trip.totalMissing', { unpriced: totals.unpriced })}`
                : ''}
            </Text>
          </View>
        </View>

        {myTrip ? null : (
          <Button
            variant="secondary"
            icon="bell"
            label={t('trip.notify')}
            onPress={() => void announce()}
          />
        )}
        {notified ? (
          <Text accessibilityRole="alert" tone="success">
            {t('trip.notified', { store: storeName })}
          </Text>
        ) : null}
        <ActiveTripsBanner householdId={householdId} userId={userId ?? ''} />
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(r) => r.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{
          ...COLUMN,
          paddingHorizontal: 20,
          paddingBottom: insets.bottom + 32,
        }}
        ListEmptyComponent={<Empty>{t('trip.empty', { store: storeName })}</Empty>}
        renderSectionHeader={({ section }) => (
          <CategoryHeader category={section.category} count={section.data.length} />
        )}
        renderItem={({ item, index, section }) => {
          const stale = item.price_date !== null && isStalePrice(item.price_date, today);
          const detail =
            item.price === null
              ? t('stores.noPrice')
              : `${t('trip.lineTotal', {
                  qty: formatAmount(item.quantity, item.unit as Unit),
                  price: formatMxn(item.price),
                  total: formatMxn(Math.round(item.quantity * item.price * 100) / 100),
                })}${item.price_date ? ` · ${priceAge(item.price_date, today)}` : ''}`;
          return (
            <ListCell first={index === 0} last={index === section.data.length - 1}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={t('list.check', { name: item.name })}
                  accessibilityState={{ checked: false }}
                  aria-checked={false}
                  onPress={() => void setBought(db, item.id, true, userId ?? '')}
                  style={{
                    width: 52,
                    minHeight: MIN_TOUCH + 14,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CheckBox checked={false} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}. ${detail}. ${t('item.edit')}`}
                  onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
                  style={{
                    flex: 1,
                    minHeight: MIN_TOUCH + 14,
                    justifyContent: 'center',
                    paddingVertical: 8,
                    paddingRight: 16,
                  }}
                >
                  <Text kind="item">{item.name}</Text>
                  <Text kind="small" tone={stale ? 'danger' : 'textMuted'}>
                    {detail}
                    {stale ? ` · ${t('stores.stale')}` : ''}
                  </Text>
                </Pressable>
              </View>
            </ListCell>
          );
        }}
      />
    </View>
  );
}
