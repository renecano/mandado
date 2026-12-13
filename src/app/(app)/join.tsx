import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { acceptInvitation, isValidCode, normalizeCode } from '@/features/households/invites';
import { takePendingInvite } from '@/features/households/pendingInvite';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { useTheme } from '@/lib/theme';

export default function Join() {
  const theme = useTheme();
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Si llegó por enlace, precarga el código recibido.
  useFocusEffect(
    useCallback(() => {
      const pending = takePendingInvite();
      if (pending) setCode(normalizeCode(pending));
    }, []),
  );

  async function submit() {
    if (!isValidCode(code)) {
      setMessage(t('join.invalidFormat'));
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { status, householdId } = await acceptInvitation(code);
      if ((status === 'ok' || status === 'already_member') && householdId) {
        router.replace({ pathname: '/household/[id]', params: { id: householdId } });
        return;
      }
      setMessage(t(`join.status.${status}`));
    } catch {
      setMessage(t('common.error'));
    }
    setBusy(false);
  }

  return (
    <Screen>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 30, fontWeight: '700', color: theme.text }}
      >
        {t('join.title')}
      </Text>
      <Text style={{ fontSize: 16, color: theme.textMuted }}>{t('join.subtitle')}</Text>
      <TextField
        label={t('join.code')}
        value={code}
        onChangeText={(v) => setCode(normalizeCode(v))}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={9}
        error={message}
        style={{ letterSpacing: 6, textAlign: 'center', fontSize: 26 }}
      />
      <Button label={t('join.submit')} onPress={submit} loading={busy} />
      <Button variant="secondary" label={t('common.cancel')} onPress={() => goBack()} />
    </Screen>
  );
}
