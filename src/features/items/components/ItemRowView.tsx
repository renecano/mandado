import { Pressable, StyleSheet, View } from 'react-native';

import { CheckBox } from '@/components/CheckBox';
import { Icon } from '@/components/Icon';
import { Text } from '@/components/Text';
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
  const detail = [item.note, who].filter(Boolean).join(' · ');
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
        <CheckBox checked={bought} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${formatAmount(item.quantity, item.unit)}. ${t('item.edit')}`}
        onPress={() => onEdit(item)}
        style={styles.body}
      >
        <View style={styles.words}>
          <Text
            kind="item"
            tone={bought ? 'textMuted' : 'text'}
            style={bought && { textDecorationLine: 'line-through' }}
          >
            {item.name}
          </Text>
          {detail ? (
            <Text kind="small" tone="textMuted">
              {detail}
            </Text>
          ) : null}
        </View>
        <Text kind="label" tone="textMuted" style={styles.amount}>
          {formatAmount(item.quantity, item.unit)}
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
          <Icon
            name="message-circle"
            color={item.comment_count > 0 ? theme.primary : theme.borderStrong}
            size={20}
          />
          {item.comment_count > 0 ? (
            <Text kind="label" tone="primary">
              {item.comment_count}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  checkTarget: {
    width: 52,
    minHeight: MIN_TOUCH + 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    minHeight: MIN_TOUCH + 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  words: { flex: 1 },
  amount: { fontVariant: ['tabular-nums'] },
  commentTarget: {
    minWidth: MIN_TOUCH + 4,
    minHeight: MIN_TOUCH + 10,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
