import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, useColorScheme, View } from 'react-native';

import { Chip, chipRow } from '@/components/Chip';
import { Icon } from '@/components/Icon';
import { t } from '@/lib/i18n';
import { FONTS, MIN_TOUCH, useTheme } from '@/lib/theme';

import { categoryColor, categoryIcon } from '../categoryLook';
import { searchCatalog } from '../search';
import type { Category, Unit } from '../model';

export type NewItemInput = { name: string; unit: Unit; category: Category };

type Props = { onSubmit: (input: NewItemInput) => void };

/** Campo de captura rápida con sugerencias del catálogo; tocar una sugerencia agrega de inmediato. */
export function AddItemBar({ onSubmit }: Props) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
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
          <Icon name="plus" color={theme.onPrimary} size={24} strokeWidth={2.5} />
        </Pressable>
      </View>
      {text.trim().length > 0 && suggestions.length > 0 ? (
        <View style={chipRow}>
          {suggestions.map((s) => (
            <Chip
              key={s.name}
              role="button"
              selected={false}
              icon={categoryIcon(s.category)}
              iconColor={categoryColor(s.category, dark)}
              label={s.name}
              accessibilityLabel={`${t('list.add')} ${s.name}`}
              onPress={() => {
                onSubmit({ name: s.name, unit: s.unit, category: s.category });
                setText('');
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    minHeight: MIN_TOUCH + 4,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontFamily: FONTS.body,
    fontSize: 17,
  },
  addButton: {
    width: MIN_TOUCH + 4,
    minHeight: MIN_TOUCH + 4,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
