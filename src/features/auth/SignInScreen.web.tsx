import { useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { normalizeCode } from '@/features/households/invites';
import { peekPendingInvite, takePendingInvite } from '@/features/households/pendingInvite';
import { InstallHint } from '@/features/install/InstallHint';
import { t, type TranslationKey } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { useTheme } from '@/lib/theme';

import { createAccount, enter, PASSWORD_MIN } from './password';
import { useSession } from './sessionContext';
import { isValidEmail } from './validation';

/** Entrada con correo y contraseña (app web, ADR 0013). */
export function SignInScreen() {
  const theme = useTheme();
  const { needsReauth } = useSession();
  const [creating, setCreating] = useState(() => !needsReauth && peekPendingInvite() !== null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState(() => peekPendingInvite() ?? '');
  const [error, setError] = useState<TranslationKey | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (!isValidEmail(email)) return setError('auth.invalidEmail');
    if (creating && password.length < PASSWORD_MIN) return setError('auth.web.shortPassword');
    setError(null);
    setBusy(true);
    const problem = creating
      ? await createAccount(email, password, invite)
      : await enter(email, password);
    setBusy(false);
    // Si salió bien, SessionProvider recibe la sesión y el guard de rutas navega solo.
    if (problem) setError(problem);
    else if (creating) takePendingInvite(); // El servidor ya la unió al hogar.
  }

  return (
    <Screen>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 30, fontWeight: '700', color: theme.text }}
      >
        {t(creating ? 'auth.web.createTitle' : 'auth.title')}
      </Text>
      <Text style={{ fontSize: 16, color: theme.textMuted }}>
        {t(
          needsReauth
            ? 'session.reauthHint'
            : creating
              ? 'auth.web.createSubtitle'
              : 'auth.web.subtitle',
        )}
      </Text>
      {creating ? (
        <TextField
          label={t('join.code')}
          value={invite}
          onChangeText={(v) => setInvite(normalizeCode(v))}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
        />
      ) : null}
      <TextField
        label={t('auth.email')}
        placeholder={t('auth.emailPlaceholder')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="username"
        autoCorrect={false}
      />
      <TextField
        label={t(creating ? 'auth.web.newPassword' : 'auth.web.password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete={creating ? 'new-password' : 'current-password'}
        onSubmitEditing={() => void submit()}
        error={error ? t(error) : null}
      />
      <Button
        label={t(creating ? 'auth.web.create' : 'auth.web.enter')}
        onPress={() => void submit()}
        loading={busy}
      />
      {needsReauth ? (
        <Button variant="secondary" label={t('session.keepOffline')} onPress={() => goBack()} />
      ) : (
        <Button
          variant="secondary"
          label={t(creating ? 'auth.web.goEnter' : 'auth.web.goCreate')}
          onPress={() => {
            setCreating(!creating);
            setError(null);
          }}
        />
      )}
      <InstallHint />
    </Screen>
  );
}
