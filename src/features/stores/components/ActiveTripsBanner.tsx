import { usePowerSync, useQuery } from '@powersync/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Text } from '@/components/Text';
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
              borderRadius: 14,
              backgroundColor: theme.accentSoft,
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
              style={{
                flex: 1,
                minHeight: MIN_TOUCH + 4,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 14,
              }}
            >
              <Icon name="store" color={theme.onAccentSoft} />
              <Text kind="strong" tone="onAccentSoft" style={{ flex: 1 }}>
                {label}
              </Text>
            </Pressable>
            {mine ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('trip.end')}
                onPress={() => void endTrip(db, trip.id)}
                style={{ minHeight: MIN_TOUCH + 4, justifyContent: 'center', padding: 12 }}
              >
                <Text kind="strong" tone="onAccentSoft" style={{ textDecorationLine: 'underline' }}>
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
