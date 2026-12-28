import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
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
      <Text kind="small" tone="textMuted">
        {indicator.label}
      </Text>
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
      <Text kind="label" style={{ flex: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 20 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
