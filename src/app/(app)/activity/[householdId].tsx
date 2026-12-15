import { useQuery } from '@powersync/react';
import { useLocalSearchParams } from 'expo-router';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ACTIVITY_QUERY, type ActivityRow } from '@/data/activityRepo';
import { activityTime, describeActivity } from '@/features/activity/format';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

export default function ActivityScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { householdId } = useLocalSearchParams<{ householdId: string }>();
  const { data: rows } = useQuery<ActivityRow>(ACTIVITY_QUERY, [householdId]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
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
        >
          {t('activity.title')}
        </Text>
      </View>
      <Text style={{ fontSize: 14, color: theme.textMuted, paddingHorizontal: 20, paddingTop: 4 }}>
        {t('activity.note')}
      </Text>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
        ListEmptyComponent={
          <Text style={{ color: theme.textMuted, fontSize: 16 }}>{t('activity.empty')}</Text>
        }
        renderItem={({ item }) => (
          <View
            accessible
            accessibilityLabel={`${describeActivity(item)}, ${activityTime(item.created_at)}`}
            style={{
              minHeight: MIN_TOUCH,
              justifyContent: 'center',
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderColor: theme.border,
            }}
          >
            <Text style={{ fontSize: 17, color: theme.text }}>{describeActivity(item)}</Text>
            <Text style={{ fontSize: 14, color: theme.textMuted }}>
              {activityTime(item.created_at)}
            </Text>
          </View>
        )}
      />
    </View>
  );
}
