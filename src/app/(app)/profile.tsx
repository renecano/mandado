import { usePowerSync } from '@powersync/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { updateProfileLocal } from '@/data/householdsRepo';
import { type Profile, useProfile } from '@/features/auth/profile';
import { useSession } from '@/features/auth/sessionContext';
import { isValidDisplayName } from '@/features/auth/validation';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';
import { usePendingChanges } from '@/features/sync/useSyncIndicator';
import { AVATAR_COLORS, MIN_TOUCH, useTheme } from '@/lib/theme';

/** Aviso de privacidad publicado (web/mandado/privacidad). Sin la variable no se muestra el botón. */
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL ?? '';

export default function ProfileScreen() {
  const { profile } = useProfile();
  if (!profile) return null;
  return <ProfileForm profile={profile} />;
}

function ProfileForm({ profile }: { profile: Profile }) {
  const db = usePowerSync();
  const pending = usePendingChanges();
  const { signOut } = useSession();
  const theme = useTheme();
  const [name, setName] = useState(profile.display_name);
  const [color, setColor] = useState<string>(profile.avatar_color);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function save() {
    if (!isValidDisplayName(name)) {
      setError(t('profile.invalidName'));
      return;
    }
    setError(null);
    await updateProfileLocal(db, profile.id, {
      display_name: name.trim(),
      avatar_color: color,
    });
    setSaved(true);
  }

  return (
    <Screen>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 30, fontWeight: '700', color: theme.text }}
      >
        {t('profile.title')}
      </Text>
      <View style={{ alignItems: 'center' }}>
        <Avatar name={name || '?'} color={color} size={88} />
      </View>
      <TextField
        label={t('profile.displayName')}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setSaved(false);
        }}
        maxLength={40}
        error={error}
      />
      <Text style={{ fontSize: 14, fontWeight: '500', color: theme.textMuted }}>
        {t('profile.color')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {AVATAR_COLORS.map((c, i) => (
          <Pressable
            key={c}
            accessibilityRole="radio"
            accessibilityLabel={t('profile.colorOption', { index: i + 1 })}
            accessibilityState={{ selected: c === color }}
            onPress={() => {
              setColor(c);
              setSaved(false);
            }}
            style={{
              width: MIN_TOUCH,
              height: MIN_TOUCH,
              borderRadius: MIN_TOUCH / 2,
              backgroundColor: c,
              borderWidth: c === color ? 4 : 0,
              borderColor: theme.text,
            }}
          />
        ))}
      </View>
      <Button
        variant="secondary"
        label={t('notifications.open')}
        onPress={() => router.push('/notifications')}
      />
      <Button label={t('common.save')} onPress={save} />
      {saved ? <Text style={{ color: theme.success }}>{t('profile.saved')}</Text> : null}
      <Button variant="secondary" label={t('common.cancel')} onPress={() => goBack()} />
      {PRIVACY_URL ? (
        <Button
          variant="secondary"
          label={t('privacy.open')}
          onPress={() => void Linking.openURL(PRIVACY_URL)}
        />
      ) : null}
      <Button
        variant="secondary"
        label={t('account.delete.open')}
        onPress={() => router.push('/delete-account')}
      />
      <Button
        variant="danger"
        label={t('auth.signOut')}
        loading={signingOut}
        onPress={() => {
          const leave = () => {
            setSigningOut(true); // sin red y con el token vencido puede tardar unos segundos
            void signOut();
          };
          if (pending > 0) {
            Alert.alert(t('auth.signOutPending', { count: pending }), undefined, [
              { text: t('common.cancel'), style: 'cancel' },
              { text: t('auth.signOut'), style: 'destructive', onPress: leave },
            ]);
          } else {
            leave();
          }
        }}
      />
    </Screen>
  );
}
