import { useQuery } from '@powersync/react';
import { useLocalSearchParams } from 'expo-router';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Empty } from '@/components/Empty';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/iconPaths';
import { ListCell } from '@/components/ListCell';
import { Text } from '@/components/Text';
import { ACTIVITY_QUERY, type ActivityRow } from '@/data/activityRepo';
import { type ActivityKind, activityTime, describeActivity } from '@/features/activity/format';
import { t } from '@/lib/i18n';
import { COLUMN, MIN_TOUCH, useTheme } from '@/lib/theme';

const KIND_ICONS: Record<ActivityKind, IconName> = {
  item_added: 'plus',
  item_bought: 'check',
  item_deleted: 'trash-2',
  item_restored: 'undo-2',
  comment_added: 'message-circle',
  store_trip: 'store',
  receipt_added: 'receipt-text',
};

export default function ActivityScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { householdId } = useLocalSearchParams<{ householdId: string }>();
  const { data: rows } = useQuery<ActivityRow>(ACTIVITY_QUERY, [householdId]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + 12 }}>
      <View style={{ ...COLUMN, paddingHorizontal: 20, paddingBottom: 8, gap: 4 }}>
        <Header title={t('activity.title')} />
        <Text kind="small" tone="textMuted">
          {t('activity.note')}
        </Text>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{
          ...COLUMN,
          padding: 20,
          paddingTop: 8,
          paddingBottom: insets.bottom + 32,
        }}
        ListEmptyComponent={<Empty>{t('activity.empty')}</Empty>}
        renderItem={({ item, index }) => (
          <ListCell first={index === 0} last={index === rows.length - 1}>
            <View
              accessible
              accessibilityLabel={`${describeActivity(item)}, ${activityTime(item.created_at)}`}
              style={{
                minHeight: MIN_TOUCH + 10,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Icon name={KIND_ICONS[item.kind]} color={theme.primary} size={20} />
              <Text style={{ flex: 1 }}>{describeActivity(item)}</Text>
              <Text kind="small" tone="textMuted">
                {activityTime(item.created_at)}
              </Text>
            </View>
          </ListCell>
        )}
      />
    </View>
  );
}
