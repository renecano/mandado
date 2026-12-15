import { useQuery } from '@powersync/react';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import {
  CONFIRM_WORD,
  isConfirmed,
  MEMBERSHIPS_QUERY,
  type MembershipRow,
  planDeletion,
} from '@/features/account/deletion';
import { useSession } from '@/features/auth/sessionContext';
import { usePendingChanges } from '@/features/sync/useSyncIndicator';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { useTheme } from '@/lib/theme';

export default function DeleteAccountScreen() {
  const theme = useTheme();
  const { userId, session, deleteAccount } = useSession();
  const pending = usePendingChanges();
  const { data } = useQuery<MembershipRow>(MEMBERSHIPS_QUERY, [userId ?? '']);
  const plan = planDeletion(data);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
    } catch {
      setBusy(false);
      setError(t('account.delete.failed'));
    }
  }

  const body = { fontSize: 16, color: theme.text } as const;
  return (
    <Screen>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 28, fontWeight: '700', color: theme.danger }}
      >
        {t('account.delete.title')}
      </Text>
      <Text style={body}>{t('account.delete.intro')}</Text>

      <Text accessibilityRole="header" style={{ ...body, fontWeight: '700' }}>
        {t('account.delete.goesAway')}
      </Text>
      <Text style={body}>{t('account.delete.goesAwayBody')}</Text>
      {plan.erased.length > 0 ? (
        <Text style={body}>{t('account.delete.erased', { names: plan.erased.join(', ') })}</Text>
      ) : null}

      <Text accessibilityRole="header" style={{ ...body, fontWeight: '700' }}>
        {t('account.delete.staysBehind')}
      </Text>
      <Text style={body}>
        {plan.kept.length > 0
          ? t('account.delete.kept', { names: plan.kept.join(', ') })
          : t('account.delete.keptNone')}
      </Text>

      {pending > 0 ? (
        <Text style={{ ...body, color: theme.danger }}>
          {t('account.delete.pending', { count: pending })}
        </Text>
      ) : null}
      {!session ? (
        <Text accessibilityRole="alert" style={{ ...body, color: theme.danger }}>
          {t('account.delete.needsNetwork')}
        </Text>
      ) : null}

      <View style={{ gap: 12 }}>
        <TextField
          label={t('account.delete.typeToConfirm', { word: CONFIRM_WORD })}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          autoCorrect={false}
          error={error}
        />
        <Button
          variant="danger"
          label={t('account.delete.confirm')}
          loading={busy}
          disabled={!isConfirmed(typed) || !session}
          onPress={confirm}
        />
        <Button variant="secondary" label={t('common.cancel')} onPress={() => goBack()} />
      </View>
    </Screen>
  );
}
