import { usePowerSync, useQuery } from '@powersync/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ACTIVE_TRIPS_QUERY, type ActiveTrip, activeTripsSince, endTrip } from '@/data/storesRepo';
import { t } from '@/lib/i18n';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

/** "Ana va a Costco": quién está en una tienda ahora. Tocarlo abre lo pendiente de ahí. */
export function ActiveTripsBanner({
  householdId,
  userId,
}: {
  householdId: string;
  userId: string;
}) {
  const theme = useTheme();
  const db = usePowerSync();
  const [since] = useState(() => activeTripsSince());
  const { data: trips } = useQuery<ActiveTrip>(ACTIVE_TRIPS_QUERY, [householdId, since]);
  if (trips.length === 0) return null;

  return (
    <View style={{ gap: 8 }}>
      {trips.map((trip) => {
        const mine = trip.user_id === userId;
        const label = mine
          ? t('trip.heading', { store: trip.store_name })
          : t('trip.banner', { name: trip.display_name ?? '…', store: trip.store_name });
        return (
          <View
            key={trip.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              borderRadius: 12,
              borderWidth: 1,
              borderColor: theme.primary,
              backgroundColor: theme.surface,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${label}. ${t('trip.bannerOpen', { store: trip.store_name })}`}
              onPress={() =>
                router.push({
                  pathname: '/shop/[householdId]/[storeId]',
                  params: { householdId, storeId: trip.store_id },
                })
              }
              style={{ flex: 1, minHeight: MIN_TOUCH + 4, justifyContent: 'center', padding: 12 }}
            >
              <Text style={{ fontSize: 16, fontWeight: '600', color: theme.text }}>{label}</Text>
            </Pressable>
            {mine ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('trip.end')}
                onPress={() => void endTrip(db, trip.id)}
                style={{ minHeight: MIN_TOUCH + 4, justifyContent: 'center', padding: 12 }}
              >
                <Text style={{ fontSize: 16, color: theme.primary, fontWeight: '600' }}>
                  {t('trip.end')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
