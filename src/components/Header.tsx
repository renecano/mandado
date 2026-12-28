import type { ReactNode } from 'react';
import { View } from 'react-native';

import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';

import { IconButton } from './IconButton';
import { Text } from './Text';

type Props = {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  /** Lo que va a la derecha del título. */
  right?: ReactNode;
};

/** Encabezado de todas las pantallas interiores: volver, título y, si acaso, una acción. */
export function Header({ title, subtitle, onBack = () => goBack(), right }: Props) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: -12 }}>
      <IconButton
        icon="chevron-left"
        label={t('household.back')}
        onPress={onBack}
        tone="text"
        size={26}
      />
      <View style={{ flex: 1 }}>
        <Text
          accessibilityRole="header"
          kind="title"
          numberOfLines={2}
          style={{ fontSize: 26, lineHeight: 32 }}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text kind="small" tone="textMuted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** Título de una sección dentro de la pantalla. */
export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 12,
        marginBottom: -6,
      }}
    >
      <Text accessibilityRole="header" kind="heading">
        {children}
      </Text>
      {right}
    </View>
  );
}
