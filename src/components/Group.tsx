import { Children, Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MIN_TOUCH, useTheme } from '@/lib/theme';

import { Icon } from './Icon';
import type { IconName } from './iconPaths';
import { Text } from './Text';

/** Renglones relacionados en una sola superficie, separados por una línea. */
export function Group({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const rows = Children.toArray(children);
  if (rows.length === 0) return null;
  return (
    <View style={[styles.group, { backgroundColor: theme.surface }]}>
      {rows.map((row, i) => (
        <Fragment key={i}>
          {i > 0 ? <View style={[styles.line, { backgroundColor: theme.border }]} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

type RowProps = {
  title: string;
  detail?: string;
  icon?: IconName;
  onPress: () => void;
  accessibilityLabel?: string;
  /** Dato a la derecha; sin él va una flecha. */
  right?: ReactNode;
  /** Botón aparte al final del renglón. */
  action?: ReactNode;
  danger?: boolean;
  /** Lo principal de la pantalla: nombre grande y dos renglones de detalle. */
  large?: boolean;
};

export function Row({
  title,
  detail,
  icon,
  onPress,
  accessibilityLabel,
  right,
  action,
  danger,
  large,
}: RowProps) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        onPress={onPress}
        style={({ pressed }) => [
          styles.press,
          large && styles.large,
          { opacity: pressed ? 0.6 : 1 },
        ]}
      >
        {icon ? <Icon name={icon} color={danger ? theme.danger : theme.primary} /> : null}
        <View style={styles.body}>
          <Text kind={large ? 'heading' : 'item'} tone={danger ? 'danger' : 'text'}>
            {title}
          </Text>
          {detail ? (
            <Text kind="small" tone="textMuted" numberOfLines={large ? 2 : 1}>
              {detail}
            </Text>
          ) : null}
        </View>
        {right ?? (danger ? null : <Icon name="chevron-right" color={theme.textMuted} size={18} />)}
      </Pressable>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: 18, overflow: 'hidden' },
  line: { height: 1, marginLeft: 16 },
  row: { flexDirection: 'row', alignItems: 'center' },
  press: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: MIN_TOUCH + 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  large: { paddingVertical: 18, paddingHorizontal: 18 },
  body: { flex: 1, gap: 1 },
});
