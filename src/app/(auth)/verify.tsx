import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { confirmOtp, requestOtp } from '@/features/auth/otp';
import { isValidEmail, isValidOtp, sanitizeOtp } from '@/features/auth/validation';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { useTheme } from '@/lib/theme';

const RESEND_SECONDS = 30;

export default function Verify() {
  const theme = useTheme();
  const { email = '' } = useLocalSearchParams<{ email: string }>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  // Sin un correo válido no hay a quién verificar.
  if (!isValidEmail(email)) return <Redirect href="/sign-in" />;

  async function submit(value = code) {
    if (!isValidOtp(value)) {
      setError(t('auth.invalidCode'));
      return;
    }
    setError(null);
    setBusy(true);
    const result = await confirmOtp(email, value);
    setBusy(false);
    // En éxito, SessionProvider recibe la sesión y el guard de rutas navega solo.
    if (!result.ok) setError(t('auth.wrongCode'));
  }

  async function resend() {
    setCooldown(RESEND_SECONDS);
    const result = await requestOtp(email);
    if (!result.ok) setError(t('common.error'));
  }

  return (
    <Screen>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 30, fontWeight: '700', color: theme.text }}
      >
        {t('auth.codeTitle')}
      </Text>
      <Text style={{ fontSize: 16, color: theme.textMuted }}>
        {t('auth.codeSubtitle', { email })}
      </Text>
      <TextField
        label={t('auth.code')}
        value={code}
        onChangeText={(v) => {
          const clean = sanitizeOtp(v);
          setCode(clean);
          if (clean.length === 6) void submit(clean);
        }}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={7}
        error={error}
        style={{ letterSpacing: 8, textAlign: 'center', fontSize: 26 }}
      />
      <Button label={t('auth.verify')} onPress={() => submit()} loading={busy} />
      <Button
        variant="secondary"
        label={cooldown > 0 ? t('auth.resendIn', { seconds: cooldown }) : t('auth.resend')}
        onPress={resend}
        disabled={cooldown > 0}
      />
      <Button
        variant="secondary"
        label={t('auth.changeEmail')}
        onPress={() => goBack('/sign-in')}
      />
    </Screen>
  );
}
