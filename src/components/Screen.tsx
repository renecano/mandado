import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLUMN, useTheme } from '@/lib/theme';

import { Weave } from './Weave';

/** `cover`: portada con la franja tejida de lado a lado (inicio y entrada). */
export function Screen({ children, cover }: { children: ReactNode; cover?: boolean }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.background }]}
      behavior="padding"
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
      >
        {cover ? <Weave height={insets.top + 50} /> : null}
        <View style={[styles.content, { paddingTop: cover ? 20 : insets.top + 12 }]}>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { ...COLUMN, paddingHorizontal: 20, gap: 16 },
});
