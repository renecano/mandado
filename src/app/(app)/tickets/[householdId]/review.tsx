import { usePowerSync, useQuery } from '@powersync/react';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Screen } from '@/components/Screen';
import { PENDING_ITEMS_QUERY, type PendingRow, saveReceipt } from '@/data/receiptsRepo';
import { addCustomStore, STORES_QUERY } from '@/data/storesRepo';
import { useSession } from '@/features/auth/session';
import { clearDraft, getDraft } from '@/features/receipts/draft';
import {
  addEmptyLine,
  assignItem,
  type DraftLine,
  formatDateEs,
  invalidLines,
  linesSum,
  parseDateEs,
  savedLines,
  totalMismatch,
} from '@/features/receipts/review';
import { formatMxn, localDate, parsePrice, type Store } from '@/features/stores/model';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

export default function ReviewTicketScreen() {
  const theme = useTheme();
  const db = usePowerSync();
  const { userId } = useSession();
  const { householdId } = useLocalSearchParams<{ householdId: string }>();
  const draft = getDraft();
  const { data: stores } = useQuery<Store>(STORES_QUERY, [householdId]);
  const { data: pending } = useQuery<PendingRow>(PENDING_ITEMS_QUERY, [householdId]);
  const today = localDate();

  const [lines, setLines] = useState<DraftLine[]>(draft?.lines ?? []);
  const [dateText, setDateText] = useState(formatDateEs(draft?.date ?? today));
  const [totalText, setTotalText] = useState(
    draft?.total === null || !draft ? '' : draft.total.toFixed(2),
  );
  const [storeId, setStoreId] = useState<string | null | undefined>(undefined);
  const [picking, setPicking] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // La tienda detectada se resuelve contra las tiendas del hogar apenas llegan de la base local.
  const detected =
    stores.find((s) => s.slug === draft?.storeKey || s.id === draft?.storeKey) ?? null;
  const selectedStore = storeId === undefined ? (detected?.id ?? null) : storeId;

  const itemName = (id: string | null) => pending.find((p) => p.id === id)?.name ?? null;

  if (!draft) {
    // Se perdió el borrador (la app se cerró): no hay nada que revisar.
    return (
      <Screen>
        <Text style={{ color: theme.text, fontSize: 17 }}>{t('receipts.readError')}</Text>
        <Button label={t('household.back')} onPress={() => goBack()} />
      </Screen>
    );
  }

  const date = parseDateEs(dateText, today);
  const total = totalText.trim() === '' ? null : parsePrice(totalText);
  const totalBad = totalText.trim() !== '' && total === null;
  const sum = linesSum(lines);
  const mismatch = totalMismatch(sum, total);
  const bad = invalidLines(lines);
  const toSave = savedLines(lines);
  const marking = toSave.filter((l) => l.itemId !== null).length;
  const leftPending = pending.length - marking;

  const update = (key: string, patch: Partial<DraftLine>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  async function createGuessedStore() {
    if (!draft?.storeGuess || !userId) return;
    try {
      const id = await addCustomStore(db, {
        householdId,
        userId,
        name: draft.storeGuess,
        kind: 'tienda',
      });
      setStoreId(id);
    } catch (e) {
      const existing = (e as { existing?: Store }).existing;
      if (existing) setStoreId(existing.id);
    }
  }

  async function save() {
    setSubmitted(true);
    if (!userId) return;
    if (date === null || totalBad || bad.length > 0) {
      setError(t('receipts.cannotSave'));
      return;
    }
    if (toSave.length === 0) {
      setError(t('receipts.nothingToSave'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveReceipt(db, {
        householdId,
        userId,
        storeId: selectedStore,
        storeText: selectedStore ? null : (draft?.storeGuess ?? null),
        purchasedOn: date,
        total,
        source: draft?.lines.length ? 'scan' : 'manual',
        lines: toSave,
      });
      clearDraft();
      goBack();
    } catch {
      setError(t('common.error'));
      setSaving(false);
    }
  }

  const inputStyle = {
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 17,
    color: theme.text,
    backgroundColor: theme.surface,
  } as const;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('household.back')}
          onPress={() => {
            clearDraft();
            goBack();
          }}
          style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 28, color: theme.text }}>‹</Text>
        </Pressable>
        <Text
          accessibilityRole="header"
          style={{ flex: 1, fontSize: 28, fontWeight: '700', color: theme.text }}
        >
          {t('receipts.review')}
        </Text>
      </View>
      <Text style={{ fontSize: 15, color: theme.textMuted }}>{t('receipts.reviewHint')}</Text>

      <Text
        accessibilityRole="header"
        style={{ fontSize: 18, fontWeight: '600', color: theme.text }}
      >
        {t('receipts.store')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {stores.map((s) => (
          <Chip
            key={s.id}
            label={s.name}
            selected={selectedStore === s.id}
            onPress={() => setStoreId(s.id)}
          />
        ))}
        <Chip
          label={t('receipts.storeNone')}
          selected={selectedStore === null}
          onPress={() => setStoreId(null)}
        />
      </View>
      {selectedStore === null && draft.storeGuess ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: theme.textMuted, fontSize: 15 }}>
            {t('receipts.storeRead', { name: draft.storeGuess })}
          </Text>
          <Button
            variant="secondary"
            label={t('receipts.storeCreate', { name: draft.storeGuess })}
            onPress={() => void createGuessedStore()}
          />
        </View>
      ) : null}

      <View style={{ gap: 6 }}>
        <Text style={{ color: theme.textMuted, fontSize: 14 }}>{t('receipts.date')}</Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            accessibilityLabel={t('receipts.date')}
            value={dateText}
            onChangeText={setDateText}
            keyboardType="numbers-and-punctuation"
            style={[
              inputStyle,
              { flex: 1, borderColor: date === null ? theme.danger : theme.borderStrong },
            ]}
          />
          <Button
            variant="secondary"
            label={t('receipts.dateToday')}
            onPress={() => setDateText(formatDateEs(today))}
          />
        </View>
        {date === null ? (
          <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: 14 }}>
            {t('receipts.dateInvalid')}
          </Text>
        ) : null}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={{ color: theme.textMuted, fontSize: 14 }}>{t('receipts.total')}</Text>
        <TextInput
          accessibilityLabel={t('receipts.total')}
          value={totalText}
          onChangeText={setTotalText}
          keyboardType="decimal-pad"
          style={[inputStyle, { borderColor: totalBad ? theme.danger : theme.borderStrong }]}
        />
        {totalBad ? (
          <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: 14 }}>
            {t('receipts.totalInvalid')}
          </Text>
        ) : null}
        {mismatch !== null && total !== null ? (
          <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: 14 }}>
            {t('receipts.mismatch', { sum: formatMxn(sum), total: formatMxn(total) })}
          </Text>
        ) : null}
      </View>

      <Text
        accessibilityRole="header"
        style={{ fontSize: 18, fontWeight: '600', color: theme.text }}
      >
        {t('receipts.linesHeading')}
      </Text>
      {lines.length === 0 ? (
        <Text style={{ color: theme.textMuted }}>{t('receipts.nothingRead')}</Text>
      ) : null}

      {lines.map((line) => {
        const invalid = submitted && bad.includes(line.key);
        const name = line.description || t('receipts.linesHeading');
        const matched = itemName(line.itemId);
        const suggested = line.suggestion ? itemName(line.suggestion.itemId) : null;
        return (
          <View
            key={line.key}
            style={{
              gap: 8,
              padding: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: invalid ? theme.danger : theme.borderStrong,
              backgroundColor: theme.surface,
              opacity: line.include ? 1 : 0.55,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Switch
                accessibilityLabel={
                  line.include ? t('receipts.exclude', { name }) : t('receipts.include', { name })
                }
                value={line.include}
                onValueChange={(include) => update(line.key, { include })}
                trackColor={{ true: theme.primary }}
              />
              <TextInput
                accessibilityLabel={t('receipts.description')}
                value={line.description}
                onChangeText={(description) => update(line.key, { description })}
                style={[inputStyle, { flex: 1, borderColor: theme.borderStrong }]}
              />
              <TextInput
                accessibilityLabel={t('receipts.price')}
                value={line.priceText}
                onChangeText={(priceText) => update(line.key, { priceText })}
                keyboardType="decimal-pad"
                style={[
                  inputStyle,
                  {
                    width: 96,
                    textAlign: 'right',
                    borderColor: invalid ? theme.danger : theme.borderStrong,
                  },
                ]}
              />
            </View>
            {line.quantity !== 1 ? (
              <Text style={{ color: theme.textMuted, fontSize: 14 }}>
                {t('receipts.quantity', { qty: line.quantity })}
              </Text>
            ) : null}
            {invalid ? (
              <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: 14 }}>
                {t('receipts.priceInvalid')}
              </Text>
            ) : null}

            {line.include ? (
              <View style={{ gap: 6 }}>
                <View
                  style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
                >
                  <Text style={{ color: matched ? theme.success : theme.textMuted, fontSize: 15 }}>
                    {matched ? t('receipts.matchedTo', { name: matched }) : t('receipts.noMatch')}
                  </Text>
                  {!matched && suggested ? (
                    <Chip
                      role="checkbox"
                      label={t('receipts.suggested', { name: suggested })}
                      selected={false}
                      onPress={() =>
                        setLines((all) => assignItem(all, line.key, line.suggestion!.itemId))
                      }
                    />
                  ) : null}
                  <Chip
                    role="checkbox"
                    label={t('receipts.pick')}
                    accessibilityLabel={t('receipts.pickFor', { name })}
                    selected={picking === line.key}
                    onPress={() => setPicking(picking === line.key ? null : line.key)}
                  />
                </View>
                {picking === line.key ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <Chip
                      label={t('receipts.pickNone')}
                      selected={line.itemId === null}
                      onPress={() => {
                        setLines((all) => assignItem(all, line.key, null));
                        setPicking(null);
                      }}
                    />
                    {pending.map((p) => (
                      <Chip
                        key={p.id}
                        label={p.name}
                        selected={line.itemId === p.id}
                        onPress={() => {
                          setLines((all) => assignItem(all, line.key, p.id));
                          setPicking(null);
                        }}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}

      <Button
        variant="secondary"
        label={t('receipts.addLine')}
        onPress={() => setLines(addEmptyLine)}
      />

      {leftPending > 0 && marking > 0 ? (
        <Text style={{ color: theme.textMuted, fontSize: 15 }}>
          {t('receipts.pendingLeft', { count: leftPending })}
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={{ color: theme.danger }}>
          {error}
        </Text>
      ) : null}
      <Button
        label={marking > 0 ? t('receipts.saveCount', { count: marking }) : t('receipts.saveButton')}
        loading={saving}
        disabled={saving}
        onPress={() => void save()}
      />
    </Screen>
  );
}
