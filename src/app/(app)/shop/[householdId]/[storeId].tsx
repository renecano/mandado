import { usePowerSync, useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, SectionList, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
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
import { formatAmount } from '@/features/items/format';
import { CATEGORIES, CATEGORY_LABELS, type Category, type Unit } from '@/features/items/model';
import { ActiveTripsBanner } from '@/features/stores/components/ActiveTripsBanner';
import {
  estimateTotal,
  formatMxn,
  isStalePrice,
  localDate,
  priceAge,
} from '@/features/stores/model';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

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
            {t('trip.heading', { store: storeName })}
          </Text>
        </View>

        <View
          accessibilityRole="summary"
          style={{
            padding: 16,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.surface,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 14, color: theme.textMuted }}>{t('trip.total')}</Text>
          <Text style={{ fontSize: 32, fontWeight: '700', color: theme.text }}>
            {formatMxn(totals.total)}
          </Text>
          <Text style={{ fontSize: 14, color: theme.textMuted }}>
            {t('trip.totalNote', { priced: totals.priced })}
            {totals.unpriced > 0 ? ` ${t('trip.totalMissing', { unpriced: totals.unpriced })}` : ''}
          </Text>
        </View>

        {myTrip ? null : <Button label={t('trip.notify')} onPress={() => void announce()} />}
        {notified ? (
          <Text accessibilityRole="alert" style={{ color: theme.success, fontSize: 16 }}>
            {t('trip.notified', { store: storeName })}
          </Text>
        ) : null}
        <ActiveTripsBanner householdId={householdId} userId={userId ?? ''} />
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
        ListEmptyComponent={
          <Text style={{ color: theme.textMuted, fontSize: 16, marginTop: 24 }}>
            {t('trip.empty', { store: storeName })}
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
            {CATEGORY_LABELS[section.category as Category]}
          </Text>
        )}
        renderItem={({ item }) => {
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
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH + 8 }}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel={t('list.check', { name: item.name })}
                accessibilityState={{ checked: false }}
                aria-checked={false}
                onPress={() => void setBought(db, item.id, true, userId ?? '')}
                style={{
                  width: MIN_TOUCH + 4,
                  minHeight: MIN_TOUCH + 8,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    borderWidth: 2,
                    borderColor: theme.textMuted,
                  }}
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.name}. ${detail}. ${t('item.edit')}`}
                onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
                style={{ flex: 1, minHeight: MIN_TOUCH + 8, justifyContent: 'center' }}
              >
                <Text style={{ fontSize: 18, fontWeight: '500', color: theme.text }}>
                  {item.name}
                </Text>
                <Text style={{ fontSize: 14, color: stale ? theme.danger : theme.textMuted }}>
                  {detail}
                  {stale ? ` · ${t('stores.stale')}` : ''}
                </Text>
              </Pressable>
            </View>
          );
        }}
      />
    </View>
  );
}
