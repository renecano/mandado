import { StyleSheet, Text, View } from 'react-native';

import { avatarInitial } from '@/features/auth/avatar';
import { t } from '@/lib/i18n';

type Props = { name: string; color: string; size?: number };

export function Avatar({ name, color, size = 44 }: Props) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('profile.avatarLabel', { name })}
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
      ]}
    >
      <Text style={[styles.initial, { fontSize: size * 0.45 }]}>{avatarInitial(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#FFFFFF', fontWeight: '700' },
});
