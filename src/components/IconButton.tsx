import { Pressable } from 'react-native';

import { MIN_TOUCH, type Theme, useTheme } from '@/lib/theme';

import { Icon } from './Icon';
import type { IconName } from './iconPaths';

type Props = {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: keyof Theme;
  size?: number;
};

/** Acción secundaria de un renglón (borrar, descartar, cerrar), solo con ícono. */
export function IconButton({ icon, label, onPress, tone = 'textMuted', size = 20 }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: MIN_TOUCH,
        minHeight: MIN_TOUCH,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.5 : 1,
      })}
    >
      <Icon name={icon} color={theme[tone]} size={size} />
    </Pressable>
  );
}
