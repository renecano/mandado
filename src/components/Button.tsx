import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { MIN_TOUCH, useTheme } from '@/lib/theme';

import { Icon } from './Icon';
import type { IconName } from './iconPaths';
import { Text } from './Text';

type Props = {
  label: string;
  onPress: () => void;
  /**
   * `primary`: la acción de la pantalla, una sola. `secondary`: alternativas. `ghost`: cancelar o cambiar.
   * `danger`: borrar o salir, en texto. `destroy`: el último paso de algo que no se deshace.
   */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'destroy';
  /** Compacto: se ajusta a su texto en lugar de ocupar el renglón. El área táctil no baja de 44. */
  small?: boolean;
  /** Compacto dentro de un renglón: centrado a lo alto. */
  inline?: boolean;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  /** Si el texto visible es ambiguo ('Agregar' repetido), el nombre completo para lector de pantalla. */
  accessibilityLabel?: string;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  small,
  inline,
  icon,
  disabled,
  loading,
  accessibilityHint,
  accessibilityLabel,
}: Props) {
  const theme = useTheme();
  const { bg, fg } = {
    primary: { bg: theme.primary, fg: theme.onPrimary },
    secondary: { bg: theme.primarySoft, fg: theme.primary },
    ghost: { bg: 'transparent', fg: theme.primary },
    danger: { bg: 'transparent', fg: theme.danger },
    destroy: { bg: theme.danger, fg: theme.onPrimary },
  }[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.target,
        small && styles.targetSmall,
        inline && { alignSelf: 'center' },
        { opacity: inactive ? 0.5 : pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.face, small && styles.faceSmall, { backgroundColor: bg }]}>
        {loading ? (
          <ActivityIndicator color={fg} />
        ) : (
          <>
            {icon ? <Icon name={icon} color={fg} size={small ? 17 : 20} /> : null}
            <Text kind="strong" style={[styles.label, small && styles.labelSmall, { color: fg }]}>
              {label}
            </Text>
          </>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { minHeight: MIN_TOUCH + 4, minWidth: MIN_TOUCH, justifyContent: 'center' },
  targetSmall: { minHeight: MIN_TOUCH, alignSelf: 'flex-start' },
  face: {
    minHeight: MIN_TOUCH + 4,
    borderRadius: 14,
    paddingHorizontal: 18,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceSmall: { minHeight: 36, borderRadius: 11, paddingHorizontal: 13, gap: 6 },
  label: { textAlign: 'center', flexShrink: 1 },
  labelSmall: { fontSize: 15, lineHeight: 20 },
});
