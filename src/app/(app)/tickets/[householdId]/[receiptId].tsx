import { usePowerSync, useQuery } from '@powersync/react';
import { useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import {
  deleteReceipt,
  RECEIPT_LINES_QUERY,
  type ReceiptLineRow,
  RECEIPTS_QUERY,
  type ReceiptRow,
} from '@/data/receiptsRepo';
import { formatDateEs } from '@/features/receipts/review';
import { formatMxn } from '@/features/stores/model';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

export default function ReceiptDetailScreen() {
  const theme = useTheme();
  const db = usePowerSync();
  const { householdId, receiptId } = useLocalSearchParams<{
    householdId: string;
    receiptId: string;
  }>();
  const { data: receipts } = useQuery<ReceiptRow>(RECEIPTS_QUERY, [householdId]);
  const { data: lines } = useQuery<ReceiptLineRow>(RECEIPT_LINES_QUERY, [receiptId]);
  const receipt = receipts.find((r) => r.id === receiptId);

  function confirmDelete() {
    Alert.alert(t('receipts.deleteConfirm'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('receipts.delete'),
        style: 'destructive',
        onPress: () => {
          void deleteReceipt(db, receiptId).then(() => goBack());
        },
      },
    ]);
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('household.back')}
          onPress={() => goBack()}
          style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 28, color: theme.text }}>‹</Text>
        </Pressable>
        <Text
          accessibilityRole="header"
          style={{ flex: 1, fontSize: 26, fontWeight: '700', color: theme.text }}
        >
          {receipt?.store_name ?? t('receipts.detail')}
        </Text>
      </View>
      {receipt ? (
        <Text style={{ color: theme.textMuted, fontSize: 15 }}>
          {formatDateEs(receipt.purchased_on)}
          {receipt.created_by_name
            ? ` · ${t('receipts.by', { name: receipt.created_by_name })}`
            : ''}
        </Text>
      ) : null}

      {lines.map((l) => (
        <View
          key={l.id}
          accessible
          accessibilityLabel={`${l.description}, ${formatMxn(l.line_total)}`}
          style={{
            minHeight: MIN_TOUCH,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderColor: theme.border,
            flexDirection: 'row',
            gap: 12,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, color: theme.text }}>{l.description}</Text>
            {l.quantity !== 1 && l.unit_price !== null ? (
              <Text style={{ fontSize: 14, color: theme.textMuted }}>
                {t('trip.lineTotal', {
                  qty: l.quantity,
                  price: formatMxn(l.unit_price),
                  total: formatMxn(l.line_total),
                })}
              </Text>
            ) : null}
            {l.matched_item_name ? (
              <Text style={{ fontSize: 14, color: theme.success }}>
                {t('receipts.boughtAs', { name: l.matched_item_name })}
              </Text>
            ) : null}
          </View>
          <Text style={{ fontSize: 17, color: theme.text }}>{formatMxn(l.line_total)}</Text>
        </View>
      ))}

      {receipt?.total !== null && receipt?.total !== undefined ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8 }}>
          <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>
            {t('receipts.total')}
          </Text>
          <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>
            {formatMxn(receipt.total)}
          </Text>
        </View>
      ) : null}

      <Button variant="danger" label={t('receipts.delete')} onPress={confirmDelete} />
    </Screen>
  );
}
