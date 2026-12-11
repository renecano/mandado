import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Screen } from '@/components/Screen';
import { useProfile } from '@/features/auth/profile';
import { t } from '@/lib/i18n';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

export default function Home() {
  const theme = useTheme();
  const { profile } = useProfile();
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text
          accessibilityRole="header"
          style={{ fontSize: 30, fontWeight: '700', color: theme.text }}
        >
          {t('app.name')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('profile.title')}
          onPress={() => router.push('/profile')}
          style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          {profile ? <Avatar name={profile.display_name} color={profile.avatar_color} /> : null}
        </Pressable>
      </View>
    </Screen>
  );
}
