import { Pressable, StyleSheet, Text, View } from 'react-native';

import { t } from '@/lib/i18n';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

import type { SyncIndicator } from './status';

export function SyncBannerView({ indicator }: { indicator: SyncIndicator }) {
  const theme = useTheme();
  const color =
    indicator.level === 'ok'
      ? theme.success
      : indicator.level === 'error'
        ? theme.danger
        : indicator.level === 'offline'
          ? theme.textMuted
          : theme.primary;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={indicator.label}
      accessibilityLiveRegion="polite"
      style={styles.row}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={{ color: theme.textMuted, fontSize: 13 }}>{indicator.label}</Text>
    </View>
  );
}

export function SessionExpiredView({ pending, onPress }: { pending: number; onPress: () => void }) {
  const theme = useTheme();
  const label =
    pending > 0 ? t('session.expiredPending', { count: pending }) : t('session.expired');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.row, { minHeight: MIN_TOUCH }]}
    >
      <View style={[styles.dot, { backgroundColor: theme.danger }]} />
      <Text style={{ flex: 1, color: theme.text, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
