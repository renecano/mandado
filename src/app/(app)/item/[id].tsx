import { usePowerSync, useQuery } from '@powersync/react';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { incrementQuantity, restoreItem, softDeleteItem, updateItem } from '@/data/itemsRepo';
import { planItemSave } from '@/features/items/editPlan';
import { formatQuantity, parseQuantity } from '@/features/items/format';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  type Item,
  UNITS,
  UNIT_LABELS,
  type Category,
  type Unit,
} from '@/features/items/model';
import { useUndo } from '@/features/undo/UndoProvider';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useQuery<Item>('SELECT * FROM items WHERE id = ?', [id]);
  const item = data[0];
  if (!item) return null;
  // `key` reinicia el formulario si cambia el artículo.
  return <ItemForm key={item.id} item={item} />;
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        minHeight: MIN_TOUCH,
        minWidth: MIN_TOUCH,
        paddingHorizontal: 14,
        borderRadius: 22,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        borderColor: selected ? theme.primary : theme.border,
        backgroundColor: selected ? theme.primary : theme.surface,
      }}
    >
      <Text style={{ color: selected ? theme.onPrimary : theme.text, fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}

function ItemForm({ item }: { item: Item }) {
  const theme = useTheme();
  const db = usePowerSync();
  const showUndo = useUndo();
  // Valores al abrir: solo se guarda lo que la persona cambia respecto a ellos.
  const [opened] = useState(item);
  const [typedQuantity, setTypedQuantity] = useState(false);
  const [name, setName] = useState(item.name);
  const [qty, setQty] = useState(formatQuantity(item.quantity));
  const [unit, setUnit] = useState<Unit>(item.unit);
  const [category, setCategory] = useState<Category>(item.category);
  const [note, setNote] = useState(item.note ?? '');
  const [error, setError] = useState<string | null>(null);

  function step(delta: number) {
    const current = parseQuantity(qty) ?? 0;
    const next = Math.max(0.001, current + delta);
    setQty(formatQuantity(next));
  }

  async function save() {
    const quantity = parseQuantity(qty);
    if (name.trim().length === 0 || quantity === null) {
      setError(t('item.invalid'));
      return;
    }
    const { patch, increment } = planItemSave(opened, {
      name,
      quantity,
      typedQuantity,
      unit,
      category,
      note,
    });
    await updateItem(db, item.id, patch);
    if (increment !== null) await incrementQuantity(db, item.id, increment);
    goBack();
  }

  return (
    <Screen>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 28, fontWeight: '700', color: theme.text }}
      >
        {t('item.edit')}
      </Text>
      <TextField
        label={t('item.name')}
        value={name}
        onChangeText={setName}
        maxLength={120}
        error={error}
      />
      <Text style={{ fontSize: 14, fontWeight: '500', color: theme.textMuted }}>
        {t('item.quantity')}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Button
          label="−"
          onPress={() => step(-1)}
          variant="secondary"
          accessibilityHint={t('item.decrease')}
        />
        <View style={{ flex: 1 }}>
          <TextField
            label={t('item.quantity')}
            value={qty}
            onChangeText={(v) => {
              setTypedQuantity(true);
              setQty(v);
            }}
            keyboardType="decimal-pad"
            style={{ textAlign: 'center' }}
          />
        </View>
        <Button
          label="+"
          onPress={() => step(1)}
          variant="secondary"
          accessibilityHint={t('item.increase')}
        />
      </View>
      <Text style={{ fontSize: 14, fontWeight: '500', color: theme.textMuted }}>
        {t('item.unit')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {UNITS.map((u) => (
          <Chip key={u} label={UNIT_LABELS[u]} selected={u === unit} onPress={() => setUnit(u)} />
        ))}
      </View>
      <Text style={{ fontSize: 14, fontWeight: '500', color: theme.textMuted }}>
        {t('item.category')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {CATEGORIES.map((c) => (
          <Chip
            key={c}
            label={CATEGORY_LABELS[c]}
            selected={c === category}
            onPress={() => setCategory(c)}
          />
        ))}
      </View>
      <TextField
        label={t('item.note')}
        value={note}
        onChangeText={setNote}
        maxLength={280}
        multiline
      />
      <Button label={t('common.save')} onPress={save} />
      <Button variant="secondary" label={t('common.cancel')} onPress={() => goBack()} />
      <Button
        variant="danger"
        label={t('item.delete')}
        onPress={async () => {
          await softDeleteItem(db, item.id);
          showUndo({
            message: t('undo.deleted', { name: item.name }),
            onUndo: () => restoreItem(db, item.id),
          });
          goBack();
        }}
      />
    </Screen>
  );
}
