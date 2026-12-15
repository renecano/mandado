import { useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import {
  PENDING_ITEMS_QUERY,
  type PendingRow,
  RECEIPTS_QUERY,
  type ReceiptRow,
} from '@/data/receiptsRepo';
import { STORES_QUERY } from '@/data/storesRepo';
import { captureWithScanner, deviceScanDeps, pickFromGallery } from '@/features/receipts/capture';
import { setDraft } from '@/features/receipts/draft';
import { buildDraft, formatDateEs } from '@/features/receipts/review';
import { readTicket } from '@/features/receipts/scan';
import { formatMxn, localDate, type Store } from '@/features/stores/model';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

import { isTicketScanAvailable } from '../../../../../modules/ticket-scan';

export default function TicketsScreen() {
  const theme = useTheme();
  const { householdId } = useLocalSearchParams<{ householdId: string }>();
  const { data: receipts } = useQuery<ReceiptRow>(RECEIPTS_QUERY, [householdId]);
  const { data: pending } = useQuery<PendingRow>(PENDING_ITEMS_QUERY, [householdId]);
  const { data: stores } = useQuery<Store>(STORES_QUERY, [householdId]);
  const [state, setState] = useState<'idle' | 'reading' | 'error'>('idle');
  const available = useMemo(() => isTicketScanAvailable(), []);

  async function read(capture: () => Promise<string[]>) {
    setState('reading');
    try {
      const pages = await capture();
      if (pages.length === 0) {
        setState('idle');
        return;
      }
      const result = await readTicket(pages, deviceScanDeps, {
        today: localDate(),
        pending: pending.map((p) => ({ id: p.id, name: p.name })),
        // Tiendas propias del hogar: se buscan por su nombre antes que el catálogo.
        extraStores: stores
          .filter((s) => s.household_id !== null)
          .map((s) => ({ key: s.id, aliases: [s.name] })),
      });
      if (result.pagesRead === 0) {
        setState('error');
        return;
      }
      setDraft({
        householdId,
        storeKey: result.parsed.storeKey,
        storeGuess: result.parsed.storeGuess,
        date: result.parsed.date,
        total: result.parsed.total,
        lines: buildDraft(result.parsed, result.matches),
      });
      setState('idle');
      router.push({ pathname: '/tickets/[householdId]/review', params: { householdId } });
    } catch {
      setState('error');
    }
  }

  function manual() {
    setDraft({ householdId, storeKey: null, storeGuess: null, date: null, total: null, lines: [] });
    router.push({ pathname: '/tickets/[householdId]/review', params: { householdId } });
  }

  const reading = state === 'reading';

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
          style={{ flex: 1, fontSize: 28, fontWeight: '700', color: theme.text }}
        >
          {t('receipts.title')}
        </Text>
      </View>

      <Text style={{ fontSize: 15, color: theme.textMuted }}>{t('receipts.privacy')}</Text>

      {available ? (
        <>
          <Button
            label={t('receipts.scan')}
            loading={reading}
            disabled={reading}
            onPress={() => void read(captureWithScanner)}
          />
          <Button
            variant="secondary"
            label={t('receipts.gallery')}
            disabled={reading}
            onPress={() => void read(pickFromGallery)}
          />
        </>
      ) : (
        <Text style={{ fontSize: 15, color: theme.textMuted }}>{t('receipts.unavailable')}</Text>
      )}
      <Button
        variant="secondary"
        label={t('receipts.manual')}
        disabled={reading}
        onPress={manual}
      />

      {reading ? (
        <Text accessibilityRole="alert" style={{ color: theme.textMuted }}>
          {t('receipts.reading')}
        </Text>
      ) : null}
      {state === 'error' ? (
        <Text accessibilityRole="alert" style={{ color: theme.danger }}>
          {t('receipts.readError')}
        </Text>
      ) : null}

      {receipts.length === 0 ? (
        <Text style={{ color: theme.textMuted, fontSize: 16 }}>{t('receipts.empty')}</Text>
      ) : (
        receipts.map((r) => (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            accessibilityLabel={`${r.store_name ?? t('receipts.title')}, ${formatDateEs(r.purchased_on)}, ${
              r.total === null ? t('receipts.noTotal') : formatMxn(r.total)
            }`}
            onPress={() =>
              router.push({
                pathname: '/tickets/[householdId]/[receiptId]',
                params: { householdId, receiptId: r.id },
              })
            }
            style={{
              minHeight: MIN_TOUCH + 12,
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderColor: theme.border,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: '600', color: theme.text }}>
                {r.store_name ?? t('receipts.title')}
              </Text>
              <Text style={{ fontSize: 14, color: theme.textMuted }}>
                {formatDateEs(r.purchased_on)} ·{' '}
                {r.line_count === 1
                  ? t('receipts.lineOne')
                  : t('receipts.lines', { count: r.line_count })}
              </Text>
            </View>
            <Text style={{ fontSize: 17, color: theme.text }}>
              {r.total === null ? t('receipts.noTotal') : formatMxn(r.total)}
            </Text>
          </Pressable>
        ))
      )}

      {__DEV__ ? (
        <Button
          variant="secondary"
          label={t('receipts.eval')}
          onPress={() =>
            router.push({ pathname: '/tickets/[householdId]/eval', params: { householdId } })
          }
        />
      ) : null}
    </Screen>
  );
}
