import { router } from 'expo-router';
import { useState } from 'react';

import { Text } from '@/components/Text';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { E2E_PASSWORD_LOGIN } from '@/features/auth/e2e';
import { E2ESignIn } from '@/features/auth/E2ESignIn';
import { requestOtp } from '@/features/auth/otp';
import { useSession } from '@/features/auth/sessionContext';
import { isValidEmail, normalizeEmail } from '@/features/auth/validation';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';

/** Entrada con código por correo (Android y demo). */
export function SignInScreen() {
  const { needsReauth } = useSession();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!isValidEmail(email)) {
      setError(t('auth.invalidEmail'));
      return;
    }
    setError(null);
    setBusy(true);
    const result = await requestOtp(email);
    setBusy(false);
    if (!result.ok) {
      setError(t('common.error'));
      return;
    }
    router.push({ pathname: '/verify', params: { email: normalizeEmail(email) } });
  }

  return (
    <Screen cover>
      <Text accessibilityRole="header" kind="title">
        {t('auth.title')}
      </Text>
      <Text tone="textMuted">{t(needsReauth ? 'session.reauthHint' : 'auth.subtitle')}</Text>
      <TextField
        label={t('auth.email')}
        placeholder={t('auth.emailPlaceholder')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        autoCorrect={false}
        onSubmitEditing={submit}
        error={error}
      />
      <Button label={t('auth.sendCode')} onPress={submit} loading={busy} />
      {E2E_PASSWORD_LOGIN ? <E2ESignIn /> : null}
      {needsReauth ? (
        <Button variant="ghost" label={t('session.keepOffline')} onPress={() => goBack()} />
      ) : null}
    </Screen>
  );
}
