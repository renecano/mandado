import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { t } from '@/lib/i18n';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

import { searchCatalog } from '../search';
import type { Category, Unit } from '../model';

export type NewItemInput = { name: string; unit: Unit; category: Category };

type Props = { onSubmit: (input: NewItemInput) => void };

/** Campo de captura rápida con sugerencias del catálogo; tocar una sugerencia agrega de inmediato. */
export function AddItemBar({ onSubmit }: Props) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const suggestions = searchCatalog(text);

  function submitFree() {
    const name = text.trim();
    if (!name) return;
    const exact = suggestions.find((s) => s.name.toLowerCase() === name.toLowerCase());
    onSubmit(
      exact
        ? { name: exact.name, unit: exact.unit, category: exact.category }
        : { name, unit: 'pieza', category: 'otros' },
    );
    setText('');
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel={t('list.addPlaceholder')}
          placeholder={t('list.addPlaceholder')}
          placeholderTextColor={theme.textMuted}
          value={text}
          onChangeText={setText}
          onSubmitEditing={submitFree}
          returnKeyType="done"
          autoCapitalize="sentences"
          maxLength={120}
          style={[
            styles.input,
            { color: theme.text, backgroundColor: theme.surface, borderColor: theme.borderStrong },
          ]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('list.add')}
          disabled={text.trim().length === 0}
          onPress={submitFree}
          style={[
            styles.addButton,
            { backgroundColor: theme.primary, opacity: text.trim().length === 0 ? 0.5 : 1 },
          ]}
        >
          <Text style={[styles.addLabel, { color: theme.onPrimary }]}>+</Text>
        </Pressable>
      </View>
      {text.trim().length > 0 && suggestions.length > 0 ? (
        <View style={styles.suggestions}>
          {suggestions.map((s) => (
            <Pressable
              key={s.name}
              accessibilityRole="button"
              accessibilityLabel={`${t('list.add')} ${s.name}`}
              onPress={() => {
                onSubmit({ name: s.name, unit: s.unit, category: s.category });
                setText('');
              }}
              style={[
                styles.chip,
                { borderColor: theme.borderStrong, backgroundColor: theme.surface },
              ]}
            >
              <Text style={{ color: theme.text, fontSize: 16 }}>{s.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    minHeight: MIN_TOUCH + 4,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 18,
  },
  addButton: {
    width: MIN_TOUCH + 4,
    minHeight: MIN_TOUCH + 4,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addLabel: { fontSize: 28, fontWeight: '600' },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
  },
});
