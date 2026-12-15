import { usePowerSync, useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { removeCustomStore, STORE_PENDING_COUNTS_QUERY, STORES_QUERY } from '@/data/storesRepo';
import { useSession } from '@/features/auth/session';
import { ActiveTripsBanner } from '@/features/stores/components/ActiveTripsBanner';
import { NewStoreForm } from '@/features/stores/components/ItemStoresSection';
import { STORE_KIND_LABELS, type Store } from '@/features/stores/model';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

export default function ChooseStoreScreen() {
  const theme = useTheme();
  const db = usePowerSync();
  const { userId } = useSession();
  const { householdId } = useLocalSearchParams<{ householdId: string }>();
  const { data: stores } = useQuery<Store>(STORES_QUERY, [householdId]);
  const { data: counts } = useQuery<{ store_id: string; pending: number }>(
    STORE_PENDING_COUNTS_QUERY,
    [householdId],
  );
  const [adding, setAdding] = useState(false);

  const pending = useMemo(() => new Map(counts.map((c) => [c.store_id, c.pending])), [counts]);
  // Primero las tiendas con pendientes (de más a menos) y luego el resto.
  const ordered = useMemo(
    () =>
      [...stores].sort(
        (a, b) =>
          (pending.get(b.id) ?? 0) - (pending.get(a.id) ?? 0) || a.name.localeCompare(b.name),
      ),
    [stores, pending],
  );

  function open(storeId: string) {
    router.push({ pathname: '/shop/[householdId]/[storeId]', params: { householdId, storeId } });
  }

  return (
    <Screen>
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
          style={{ flex: 1, fontSize: 28, fontWeight: '700', color: theme.text }}
        >
          {t('trip.title')}
        </Text>
      </View>
      <Text style={{ fontSize: 16, color: theme.textMuted }}>{t('trip.subtitle')}</Text>

      <ActiveTripsBanner householdId={householdId} userId={userId ?? ''} />

      {ordered.map((store) => {
        const n = pending.get(store.id) ?? 0;
        const count =
          n === 0
            ? t('trip.nonePending')
            : n === 1
              ? t('trip.pendingOne')
              : t('trip.pendingMany', { count: n });
        return (
          <View
            key={store.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              borderRadius: 12,
              borderWidth: 1,
              borderColor: n > 0 ? theme.primary : theme.border,
              backgroundColor: theme.surface,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${store.name}. ${count}`}
              onPress={() => open(store.id)}
              style={{ flex: 1, minHeight: MIN_TOUCH + 16, justifyContent: 'center', padding: 12 }}
            >
              <Text style={{ fontSize: 18, fontWeight: '600', color: theme.text }}>
                {store.name}
                {store.household_id ? `  · ${t('stores.custom')}` : ''}
              </Text>
              <Text style={{ fontSize: 14, color: theme.textMuted }}>
                {STORE_KIND_LABELS[store.kind]} · {count}
              </Text>
            </Pressable>
            {store.household_id ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('stores.remove', { store: store.name })}
                onPress={() =>
                  Alert.alert(t('stores.remove', { store: store.name }), undefined, [
                    { text: t('common.cancel'), style: 'cancel' },
                    {
                      text: t('household.confirm'),
                      style: 'destructive',
                      onPress: () => void removeCustomStore(db, store.id),
                    },
                  ])
                }
                style={{
                  minWidth: MIN_TOUCH,
                  minHeight: MIN_TOUCH,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 22, color: theme.textMuted }}>×</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}

      {adding ? (
        <NewStoreForm
          householdId={householdId}
          userId={userId ?? ''}
          onCreated={(id) => {
            setAdding(false);
            open(id);
          }}
        />
      ) : (
        <Button variant="secondary" label={t('stores.add')} onPress={() => setAdding(true)} />
      )}
    </Screen>
  );
}
