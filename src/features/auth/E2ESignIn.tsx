import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { supabase } from '@/lib/supabase';

/** Solo existe en builds de prueba (ver `e2e.ts`). Sin textos traducidos a propósito: no es producto. */
export function E2ESignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    const { error: failure } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (failure) setError(failure.message);
  }

  return (
    <View style={{ gap: 12 }}>
      <TextField
        label="E2E correo"
        testID="e2e-email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
      />
      <TextField
        label="E2E contraseña"
        testID="e2e-password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        error={error}
      />
      <Button label="E2E entrar" onPress={submit} loading={busy} />
    </View>
  );
}
