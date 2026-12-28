import { useColorScheme, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Text } from '@/components/Text';
import { t } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

import { categoryColor, categoryIcon } from '../categoryLook';
import { CATEGORY_LABELS, type Category } from '../model';

/** Letrero de pasillo sobre cada grupo de la lista. */
export function CategoryHeader({
  category,
  count,
}: {
  category: Category | 'bought';
  count: number;
}) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const bought = category === 'bought';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 4,
        paddingTop: 22,
        paddingBottom: 8,
      }}
    >
      <Icon
        name={bought ? 'shopping-bag' : categoryIcon(category)}
        color={bought ? theme.textMuted : categoryColor(category, dark)}
      />
      <Text accessibilityRole="header" kind="heading" style={{ flex: 1, fontSize: 18 }}>
        {bought ? t('list.bought') : CATEGORY_LABELS[category]}
      </Text>
      <Text kind="small" tone="textMuted">
        {count}
      </Text>
    </View>
  );
}
