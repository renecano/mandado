import { useQuery } from '@powersync/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { Text } from '@/components/Text';
import { Header } from '@/components/Header';
import { Empty } from '@/components/Empty';
import { Group, Row } from '@/components/Group';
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

import { isTicketScanAvailable } from '../../../../../modules/ticket-scan';

export default function TicketsScreen() {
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
      <Header title={t('receipts.title')} />

      <Text tone="textMuted">{t('receipts.privacy')}</Text>

      {available ? (
        <>
          <Button
            icon="scan-line"
            label={t('receipts.scan')}
            loading={reading}
            disabled={reading}
            onPress={() => void read(captureWithScanner)}
          />
          <Button
            variant="secondary"
            icon="image"
            label={t('receipts.gallery')}
            disabled={reading}
            onPress={() => void read(pickFromGallery)}
          />
        </>
      ) : (
        <Text tone="textMuted">{t('receipts.unavailable')}</Text>
      )}
      <Button
        variant="ghost"
        icon="pencil"
        label={t('receipts.manual')}
        disabled={reading}
        onPress={manual}
      />

      {reading ? (
        <Text accessibilityRole="alert" tone="textMuted">
          {t('receipts.reading')}
        </Text>
      ) : null}
      {state === 'error' ? (
        <Text accessibilityRole="alert" tone="danger">
          {t('receipts.readError')}
        </Text>
      ) : null}

      {receipts.length === 0 ? (
        <Empty>{t('receipts.empty')}</Empty>
      ) : (
        <Group>
          {receipts.map((r) => {
            const total = r.total === null ? t('receipts.noTotal') : formatMxn(r.total);
            const date = formatDateEs(r.purchased_on);
            const lines =
              r.line_count === 1
                ? t('receipts.lineOne')
                : t('receipts.lines', { count: r.line_count });
            return (
              <Row
                key={r.id}
                title={r.store_name ?? t('receipts.title')}
                detail={`${date} · ${lines}`}
                accessibilityLabel={`${r.store_name ?? t('receipts.title')}, ${date}, ${total}`}
                onPress={() =>
                  router.push({
                    pathname: '/tickets/[householdId]/[receiptId]',
                    params: { householdId, receiptId: r.id },
                  })
                }
                right={
                  <Text kind="strong" style={{ fontVariant: ['tabular-nums'] }}>
                    {total}
                  </Text>
                }
              />
            );
          })}
        </Group>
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
