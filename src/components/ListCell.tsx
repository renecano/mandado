import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/lib/theme';

/** Renglón de una lista larga que se ve igual que uno de `Group`: la superficie se arma por partes. */
export function ListCell({
  first,
  last,
  children,
}: {
  first: boolean;
  last: boolean;
  children: ReactNode;
}) {
  const theme = useTheme();
  const top = first ? 18 : 0;
  const bottom = last ? 18 : 0;
  return (
    <View
      style={{
        backgroundColor: theme.surface,
        borderTopLeftRadius: top,
        borderTopRightRadius: top,
        borderBottomLeftRadius: bottom,
        borderBottomRightRadius: bottom,
      }}
    >
      {first ? null : <View style={{ height: 1, marginLeft: 52, backgroundColor: theme.border }} />}
      {children}
    </View>
  );
}
