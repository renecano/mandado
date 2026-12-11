import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { type Profile, updateProfile, useProfile } from '@/features/auth/profile';
import { useSession } from '@/features/auth/session';
import { isValidDisplayName } from '@/features/auth/validation';
import { t } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { AVATAR_COLORS, MIN_TOUCH, useTheme } from '@/lib/theme';

export default function ProfileScreen() {
  const { profile, reload } = useProfile();
  if (!profile) return null;
  return <ProfileForm profile={profile} onSaved={reload} />;
}

function ProfileForm({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const theme = useTheme();
  const { session } = useSession();
  const [name, setName] = useState(profile.display_name);
  const [color, setColor] = useState<string>(profile.avatar_color);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    if (!session) return;
    if (!isValidDisplayName(name)) {
      setError(t('profile.invalidName'));
      return;
    }
    setError(null);
    const ok = await updateProfile(session.user.id, {
      display_name: name.trim(),
      avatar_color: color,
    });
    if (!ok) {
      setError(t('common.error'));
      return;
    }
    setSaved(true);
    onSaved();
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
      <Button label={t('common.save')} onPress={save} />
      {saved ? <Text style={{ color: theme.success }}>{t('profile.saved')}</Text> : null}
      <Button variant="secondary" label={t('common.cancel')} onPress={() => router.back()} />
      <Button
        variant="danger"
        label={t('auth.signOut')}
        onPress={() => void supabase.auth.signOut()}
      />
    </Screen>
  );
}
