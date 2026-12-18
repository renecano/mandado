import { usePowerSync, useQuery } from '@powersync/react';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { addItem } from '@/data/itemsRepo';
import {
  DISMISSALS_QUERY,
  type DismissalRow,
  dismissSuggestion,
  ITEM_CATEGORIES_QUERY,
  PENDING_NAMES_QUERY,
  PURCHASE_DAYS_QUERY,
  type PurchaseDayRow,
} from '@/data/restockRepo';
import { STORES_QUERY } from '@/data/storesRepo';
import { normalizeName } from '@/features/receipts/text';
import { formatMxn, localDate, type Store } from '@/features/stores/model';
import { t } from '@/lib/i18n';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

import { buildProducts } from '../products';
import { dayNumber, displayRange, suggest, whenText } from '../suggest';

const SHOWN = 3;

type Props = { householdId: string; listId: string; userId: string | null };

/** Sugerencias de recompra: lo que probablemente se te acaba, con "Agregar" y "Descartar". */
function rangeText(s: { low: number; high: number }): string {
  const range = displayRange(s.low, s.high);
  return range ? t('restock.range', range) : '';
}

export function RestockSuggestions({ householdId, listId, userId }: Props) {
  const theme = useTheme();
  const db = usePowerSync();
  const { data: purchases } = useQuery<PurchaseDayRow>(PURCHASE_DAYS_QUERY, [householdId]);
  const { data: categories } = useQuery<{ name: string; category: string }>(ITEM_CATEGORIES_QUERY, [
    householdId,
  ]);
  const { data: pendingNames } = useQuery<{ name: string }>(PENDING_NAMES_QUERY, [householdId]);
  const { data: dismissals } = useQuery<DismissalRow>(DISMISSALS_QUERY, [householdId]);
  const { data: stores } = useQuery<Store>(STORES_QUERY, [householdId]);
  const [expanded, setExpanded] = useState(false);

  const today = localDate();
  const suggestions = useMemo(
    () =>
      suggest(buildProducts(purchases, categories, new Map(stores.map((s) => [s.id, s.name]))), {
        today: dayNumber(today),
        pendingKeys: new Set(pendingNames.map((p) => normalizeName(p.name))),
        dismissals: dismissals.map((d) => ({
          itemKey: d.item_key,
          day: dayNumber(d.dismissed_on),
        })),
      }),
    [purchases, categories, stores, pendingNames, dismissals, today],
  );

  if (suggestions.length === 0 || !userId) return null;
  const visible = expanded ? suggestions : suggestions.slice(0, SHOWN);

  return (
    <View
      accessibilityLabel={t('restock.title')}
      style={{
        gap: 10,
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.surface,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ fontSize: 18, fontWeight: '700', color: theme.text }}
      >
        {t('restock.title')}
      </Text>
      {visible.map((s) => (
        <View key={s.itemKey} style={{ gap: 6 }}>
          <Text style={{ fontSize: 17, color: theme.text }}>
            {t('restock.line', { name: s.name, when: whenText(s.daysLeft) })}
          </Text>
          {s.lastPrice !== null ? (
            <Text style={{ fontSize: 14, color: theme.textMuted }}>
              {s.lastStoreName
                ? t('restock.lastTime', { store: s.lastStoreName, price: formatMxn(s.lastPrice) })
                : t('restock.lastPrice', { price: formatMxn(s.lastPrice) })}
            </Text>
          ) : null}
          <Text style={{ fontSize: 14, color: theme.textMuted }}>
            {s.intervals === 0 ? t('restock.byCategory') : rangeText(s)}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button
                label={t('restock.add')}
                accessibilityLabel={t('restock.addLabel', { name: s.name })}
                onPress={() => void addItem(db, { listId, householdId, userId, name: s.name })}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                variant="secondary"
                label={t('restock.dismiss')}
                accessibilityLabel={t('restock.dismissLabel', { name: s.name })}
                onPress={() =>
                  void dismissSuggestion(db, {
                    householdId,
                    userId,
                    itemKey: s.itemKey,
                    itemName: s.name,
                    day: today,
                  })
                }
              />
            </View>
          </View>
        </View>
      ))}
      {suggestions.length > SHOWN ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setExpanded(!expanded)}
          style={{ minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          <Text style={{ color: theme.primary, fontSize: 16 }}>
            {expanded
              ? t('restock.less')
              : t('restock.more', { count: suggestions.length - SHOWN })}
          </Text>
        </Pressable>
      ) : null}
      <Text style={{ fontSize: 13, color: theme.textMuted }}>{t('restock.note')}</Text>
    </View>
  );
}
