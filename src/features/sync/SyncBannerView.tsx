import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/lib/theme';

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

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
