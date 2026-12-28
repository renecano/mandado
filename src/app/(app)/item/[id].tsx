import { usePowerSync, useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useColorScheme, View } from 'react-native';

import { Text } from '@/components/Text';
import { Header } from '@/components/Header';
import { Group, Row } from '@/components/Group';
import { Button } from '@/components/Button';
import { Chip, chipRow } from '@/components/Chip';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { incrementQuantity, restoreItem, softDeleteItem, updateItem } from '@/data/itemsRepo';
import { categoryColor, categoryIcon } from '@/features/items/categoryLook';
import { planItemSave } from '@/features/items/editPlan';
import { ItemStoresSection } from '@/features/stores/components/ItemStoresSection';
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

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useQuery<Item>('SELECT * FROM items WHERE id = ?', [id]);
  const item = data[0];
  if (!item) return null;
  // `key` reinicia el formulario si cambia el artículo.
  return <ItemForm key={item.id} item={item} />;
}

function ItemForm({ item }: { item: Item }) {
  const db = usePowerSync();
  const showUndo = useUndo();
  const dark = useColorScheme() === 'dark';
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
      <Header title={t('item.edit')} />
      <TextField
        label={t('item.name')}
        value={name}
        onChangeText={setName}
        maxLength={120}
        error={error}
      />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <Button
          label="−"
          accessibilityLabel={t('item.decrease')}
          onPress={() => step(-1)}
          variant="secondary"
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
          accessibilityLabel={t('item.increase')}
          onPress={() => step(1)}
          variant="secondary"
        />
      </View>
      <View style={{ gap: 8 }}>
        <Text kind="label" tone="textMuted">
          {t('item.unit')}
        </Text>
        <View style={chipRow}>
          {UNITS.map((u) => (
            <Chip key={u} label={UNIT_LABELS[u]} selected={u === unit} onPress={() => setUnit(u)} />
          ))}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Text kind="label" tone="textMuted">
          {t('item.category')}
        </Text>
        <View style={chipRow}>
          {CATEGORIES.map((c) => (
            <Chip
              key={c}
              icon={categoryIcon(c)}
              iconColor={categoryColor(c, dark)}
              label={CATEGORY_LABELS[c]}
              selected={c === category}
              onPress={() => setCategory(c)}
            />
          ))}
        </View>
      </View>
      <TextField
        label={t('item.note')}
        value={note}
        onChangeText={setNote}
        maxLength={280}
        multiline
      />
      <Button label={t('common.save')} onPress={save} />
      <ItemStoresSection itemId={item.id} householdId={item.household_id} unit={unit} />
      <View style={{ height: 8 }} />
      <Group>
        <Row
          icon="message-circle"
          title={t('comments.button')}
          onPress={() =>
            router.push({ pathname: '/comments/[itemId]', params: { itemId: item.id } })
          }
        />
        <Row
          icon="trash-2"
          danger
          title={t('item.delete')}
          onPress={async () => {
            await softDeleteItem(db, item.id);
            showUndo({
              message: t('undo.deleted', { name: item.name }),
              onUndo: () => restoreItem(db, item.id),
            });
            goBack();
          }}
        />
      </Group>
    </Screen>
  );
}
