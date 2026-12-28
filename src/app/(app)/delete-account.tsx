import { useQuery } from '@powersync/react';
import { useState } from 'react';
import { View } from 'react-native';

import { Text } from '@/components/Text';
import { Header } from '@/components/Header';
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

export default function DeleteAccountScreen() {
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

  return (
    <Screen>
      <Header title={t('account.delete.title')} />
      <Text>{t('account.delete.intro')}</Text>

      <Text accessibilityRole="header" kind="heading">
        {t('account.delete.goesAway')}
      </Text>
      <Text>{t('account.delete.goesAwayBody')}</Text>
      {plan.erased.length > 0 ? (
        <Text>{t('account.delete.erased', { names: plan.erased.join(', ') })}</Text>
      ) : null}

      <Text accessibilityRole="header" kind="heading">
        {t('account.delete.staysBehind')}
      </Text>
      <Text>
        {plan.kept.length > 0
          ? t('account.delete.kept', { names: plan.kept.join(', ') })
          : t('account.delete.keptNone')}
      </Text>

      {pending > 0 ? (
        <Text tone="danger">{t('account.delete.pending', { count: pending })}</Text>
      ) : null}
      {!session ? (
        <Text accessibilityRole="alert" tone="danger">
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
          variant="destroy"
          label={t('account.delete.confirm')}
          loading={busy}
          disabled={!isConfirmed(typed) || !session}
          onPress={confirm}
        />
        <Button variant="ghost" label={t('common.cancel')} onPress={() => goBack()} />
      </View>
    </Screen>
  );
}
