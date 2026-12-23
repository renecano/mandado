import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ItemRow } from '@/data/itemsRepo';
import { t } from '@/lib/i18n';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

import { formatAmount } from '../format';

type Props = {
  item: ItemRow;
  onToggle: (item: ItemRow) => void;
  onEdit: (item: ItemRow) => void;
  /** Abre el hilo de comentarios del artículo. */
  onComments?: (item: ItemRow) => void;
};

export function ItemRowView({ item, onToggle, onEdit, onComments }: Props) {
  const theme = useTheme();
  const bought = item.status === 'bought';
  const who = bought
    ? item.bought_by_name && t('list.boughtBy', { name: item.bought_by_name })
    : item.added_by_name && t('list.addedBy', { name: item.added_by_name });
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={t(bought ? 'list.uncheck' : 'list.check', { name: item.name })}
        accessibilityState={{ checked: bought }}
        aria-checked={bought}
        onPress={() => onToggle(item)}
        style={styles.checkTarget}
      >
        <View
          style={[
            styles.box,
            {
              borderColor: bought ? theme.primary : theme.textMuted,
              backgroundColor: bought ? theme.primary : 'transparent',
            },
          ]}
        >
          {bought ? <Text style={{ color: theme.onPrimary, fontWeight: '700' }}>✓</Text> : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${formatAmount(item.quantity, item.unit)}. ${t('item.edit')}`}
        onPress={() => onEdit(item)}
        style={styles.body}
      >
        <Text
          style={[
            styles.name,
            { color: bought ? theme.textMuted : theme.text },
            bought && { textDecorationLine: 'line-through' },
          ]}
        >
          {item.name}
        </Text>
        <Text style={{ color: theme.textMuted, fontSize: 14 }}>
          {formatAmount(item.quantity, item.unit)}
          {item.note ? ` · ${item.note}` : ''}
          {who ? ` · ${who}` : ''}
        </Text>
      </Pressable>
      {onComments ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            item.comment_count > 0
              ? t('comments.openCount', { name: item.name, count: item.comment_count })
              : t('comments.open', { name: item.name })
          }
          onPress={() => onComments(item)}
          style={styles.commentTarget}
        >
          <Text
            style={{
              fontSize: 20,
              color: item.comment_count > 0 ? theme.primary : theme.textMuted,
            }}
          >
            💬
          </Text>
          {item.comment_count > 0 ? (
            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.primary }}>
              {item.comment_count}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH + 8 },
  checkTarget: {
    width: MIN_TOUCH + 4,
    minHeight: MIN_TOUCH + 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, minHeight: MIN_TOUCH + 8, justifyContent: 'center', paddingRight: 8 },
  name: { fontSize: 18, fontWeight: '500' },
  commentTarget: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH + 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
