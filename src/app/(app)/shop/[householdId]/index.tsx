import { usePowerSync, useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert } from 'react-native';

import { Text } from '@/components/Text';
import { Header } from '@/components/Header';
import { Group, Row } from '@/components/Group';
import { IconButton } from '@/components/IconButton';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { removeCustomStore, STORE_PENDING_COUNTS_QUERY, STORES_QUERY } from '@/data/storesRepo';
import { useSession } from '@/features/auth/session';
import { ActiveTripsBanner } from '@/features/stores/components/ActiveTripsBanner';
import { NewStoreForm } from '@/features/stores/components/ItemStoresSection';
import { STORE_KIND_LABELS, type Store } from '@/features/stores/model';
import { t } from '@/lib/i18n';

export default function ChooseStoreScreen() {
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
      <Header title={t('trip.title')} />
      <Text tone="textMuted">{t('trip.subtitle')}</Text>

      <ActiveTripsBanner householdId={householdId} userId={userId ?? ''} />

      <Group>
        {ordered.map((store) => {
          const n = pending.get(store.id) ?? 0;
          const count =
            n === 0
              ? t('trip.nonePending')
              : n === 1
                ? t('trip.pendingOne')
                : t('trip.pendingMany', { count: n });
          return (
            <Row
              key={store.id}
              title={store.name + (store.household_id ? ` · ${t('stores.custom')}` : '')}
              detail={`${STORE_KIND_LABELS[store.kind]} · ${count}`}
              accessibilityLabel={`${store.name}. ${count}`}
              onPress={() => open(store.id)}
              right={
                n > 0 ? (
                  <Text kind="title" tone="primary" style={{ fontSize: 24, lineHeight: 28 }}>
                    {n}
                  </Text>
                ) : undefined
              }
              action={
                store.household_id ? (
                  <IconButton
                    icon="x"
                    label={t('stores.remove', { store: store.name })}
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
                  />
                ) : null
              }
            />
          );
        })}
      </Group>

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
        <Button
          small
          icon="plus"
          variant="secondary"
          label={t('stores.add')}
          onPress={() => setAdding(true)}
        />
      )}
    </Screen>
  );
}
