import { usePowerSync, useQuery } from '@powersync/react';
import { useLocalSearchParams } from 'expo-router';
import { Alert, View } from 'react-native';

import { Text } from '@/components/Text';
import { Header } from '@/components/Header';
import { Weave } from '@/components/Weave';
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
      <Header title={receipt?.store_name ?? t('receipts.detail')} />
      {receipt ? (
        <Text tone="textMuted">
          {formatDateEs(receipt.purchased_on)}
          {receipt.created_by_name
            ? ` · ${t('receipts.by', { name: receipt.created_by_name })}`
            : ''}
        </Text>
      ) : null}

      <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: theme.surface }}>
        <Weave height={10} cell={2.5} />
        <View style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
          {lines.map((l) => (
            <View
              key={l.id}
              accessible
              accessibilityLabel={`${l.description}, ${formatMxn(l.line_total)}`}
              style={{
                minHeight: MIN_TOUCH,
                paddingVertical: 10,
                flexDirection: 'row',
                gap: 12,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text>{l.description}</Text>
                {l.quantity !== 1 && l.unit_price !== null ? (
                  <Text kind="small" tone="textMuted">
                    {t('trip.lineTotal', {
                      qty: l.quantity,
                      price: formatMxn(l.unit_price),
                      total: formatMxn(l.line_total),
                    })}
                  </Text>
                ) : null}
                {l.matched_item_name ? (
                  <Text kind="small" tone="success">
                    {t('receipts.boughtAs', { name: l.matched_item_name })}
                  </Text>
                ) : null}
              </View>
              <Text style={{ fontVariant: ['tabular-nums'] }}>{formatMxn(l.line_total)}</Text>
            </View>
          ))}
          {receipt?.total !== null && receipt?.total !== undefined ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 14,
                marginTop: 6,
                borderTopWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: theme.borderStrong,
              }}
            >
              <Text kind="strong">{t('receipts.total')}</Text>
              <Text kind="heading" style={{ fontVariant: ['tabular-nums'] }}>
                {formatMxn(receipt.total)}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <Button
        variant="danger"
        icon="trash-2"
        label={t('receipts.delete')}
        onPress={confirmDelete}
      />
    </Screen>
  );
}
