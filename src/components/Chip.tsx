import { Pressable, StyleSheet, View } from 'react-native';

import { MIN_TOUCH, useTheme } from '@/lib/theme';

import { Icon } from './Icon';
import type { IconName } from './iconPaths';
import { Text } from './Text';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** `radio` para una opción única, `checkbox` para varias a la vez, `button` si solo abre algo. */
  role?: 'radio' | 'checkbox' | 'button';
  icon?: IconName;
  iconColor?: string;
  accessibilityLabel?: string;
};

export function Chip({
  label,
  selected,
  onPress,
  role = 'radio',
  icon,
  iconColor,
  accessibilityLabel,
}: Props) {
  const theme = useTheme();
  const color = selected ? theme.primary : theme.text;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={
        role === 'button' ? undefined : role === 'radio' ? { selected } : { checked: selected }
      }
      aria-checked={role === 'button' ? undefined : selected}
      onPress={onPress}
      style={({ pressed }) => [styles.target, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View
        style={[
          styles.face,
          {
            borderColor: selected ? theme.primary : theme.border,
            backgroundColor: selected ? theme.primarySoft : theme.surface,
          },
        ]}
      >
        {icon ? <Icon name={icon} color={iconColor ?? color} size={17} /> : null}
        <Text kind="label" style={{ fontSize: 15, color }}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

/** Fila de opciones. El hueco vertical ya lo da el área táctil de cada una. */
export const chipRow = {
  flexDirection: 'row',
  flexWrap: 'wrap',
  columnGap: 8,
  marginVertical: -4,
} as const;

const styles = StyleSheet.create({
  target: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, justifyContent: 'center' },
  face: {
    minHeight: 36,
    borderRadius: 11,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
