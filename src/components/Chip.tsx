import { Pressable, Text } from 'react-native';

import { MIN_TOUCH, useTheme } from '@/lib/theme';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** `radio` para una opción única, `checkbox` para varias a la vez. */
  role?: 'radio' | 'checkbox';
  accessibilityLabel?: string;
};

export function Chip({ label, selected, onPress, role = 'radio', accessibilityLabel }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={role === 'radio' ? { selected } : { checked: selected }}
      aria-checked={selected}
      onPress={onPress}
      style={{
        minHeight: MIN_TOUCH,
        minWidth: MIN_TOUCH,
        paddingHorizontal: 14,
        borderRadius: 22,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        borderColor: selected ? theme.primary : theme.borderStrong,
        backgroundColor: selected ? theme.primary : theme.surface,
      }}
    >
      <Text style={{ color: selected ? theme.onPrimary : theme.text, fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}
