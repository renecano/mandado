import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { requestOtp } from '@/features/auth/otp';
import { useSession } from '@/features/auth/sessionContext';
import { isValidEmail, normalizeEmail } from '@/features/auth/validation';
import { t } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

export default function SignIn() {
  const theme = useTheme();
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
    <Screen>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 30, fontWeight: '700', color: theme.text }}
      >
        {t('auth.title')}
      </Text>
      <Text style={{ fontSize: 16, color: theme.textMuted }}>
        {t(needsReauth ? 'session.reauthHint' : 'auth.subtitle')}
      </Text>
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
      {needsReauth ? (
        <Button
          variant="secondary"
          label={t('session.keepOffline')}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
      ) : null}
    </Screen>
  );
}
