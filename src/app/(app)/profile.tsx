import { usePowerSync } from '@powersync/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { Text } from '@/components/Text';
import { Header } from '@/components/Header';
import { Avatar } from '@/components/Avatar';
import { Group, Row } from '@/components/Group';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { updateProfileLocal } from '@/data/householdsRepo';
import { type Profile, useProfile } from '@/features/auth/profile';
import { useSession } from '@/features/auth/sessionContext';
import { isValidDisplayName } from '@/features/auth/validation';
import { PUSH_AVAILABLE } from '@/features/notifications/available';
import { t } from '@/lib/i18n';
import { usePendingChanges } from '@/features/sync/useSyncIndicator';
import { AVATAR_COLORS, MIN_TOUCH, useTheme } from '@/lib/theme';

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

  function leave() {
    setSigningOut(true); // sin red y con el token vencido puede tardar unos segundos
    void signOut();
  }

  function askSignOut() {
    if (signingOut) return;
    if (pending === 0) return leave();
    Alert.alert(t('auth.signOutPending', { count: pending }), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('auth.signOut'), style: 'destructive', onPress: leave },
    ]);
  }

  return (
    <Screen>
      <Header title={t('profile.title')} />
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
      <View style={{ gap: 8 }}>
        <Text kind="label" tone="textMuted">
          {t('profile.color')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {AVATAR_COLORS.map((c, i) => (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityLabel={t('profile.colorOption', { index: i + 1 })}
              accessibilityState={{ selected: c === color }}
              aria-checked={c === color}
              onPress={() => {
                setColor(c);
                setSaved(false);
              }}
              style={{
                width: MIN_TOUCH,
                height: MIN_TOUCH,
                padding: 4,
                borderRadius: MIN_TOUCH / 2,
                borderWidth: 2.5,
                borderColor: c === color ? theme.text : 'transparent',
              }}
            >
              <View style={{ flex: 1, borderRadius: MIN_TOUCH / 2, backgroundColor: c }} />
            </Pressable>
          ))}
        </View>
      </View>
      <Button label={t('common.save')} onPress={save} />
      {saved ? (
        <Text accessibilityRole="alert" tone="success" style={{ textAlign: 'center' }}>
          {t('profile.saved')}
        </Text>
      ) : null}

      <View style={{ height: 8 }} />
      <Group>
        {PUSH_AVAILABLE ? (
          <Row
            icon="bell"
            title={t('notifications.open')}
            onPress={() => router.push('/notifications')}
          />
        ) : null}
        <Row
          icon="log-out"
          title={t('auth.signOut')}
          right={signingOut ? <ActivityIndicator color={theme.primary} /> : undefined}
          onPress={askSignOut}
        />
        <Row
          icon="trash-2"
          danger
          title={t('account.delete.open')}
          onPress={() => router.push('/delete-account')}
        />
      </Group>
    </Screen>
  );
}
