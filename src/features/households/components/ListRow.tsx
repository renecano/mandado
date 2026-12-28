import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Row } from '@/components/Group';
import { Text } from '@/components/Text';
import type { ListSummaryRow } from '@/data/householdsRepo';
import { t } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

type Props = {
  list: ListSummaryRow;
  accessibilityLabel?: string;
  action?: ReactNode;
  large?: boolean;
};

/** Una lista con cuánto falta y qué: se sabe si hay que ir al súper sin abrirla. */
export function ListRow({ list, accessibilityLabel, action, large }: Props) {
  const theme = useTheme();
  return (
    <Row
      large={large}
      title={list.name}
      detail={list.preview ?? t('home.listDone')}
      accessibilityLabel={accessibilityLabel}
      onPress={() => router.push({ pathname: '/list/[id]', params: { id: list.id } })}
      action={action}
      right={
        list.pending > 0 ? (
          <View style={{ alignItems: 'center', minWidth: 40 }}>
            <Text
              kind="title"
              tone="primary"
              style={large ? { fontSize: 34, lineHeight: 36 } : { fontSize: 26, lineHeight: 28 }}
            >
              {list.pending}
            </Text>
            <Text kind="small" tone="textMuted" style={{ fontSize: 12, lineHeight: 14 }}>
              {t(list.pending === 1 ? 'home.pendingOne' : 'home.pendingMany')}
            </Text>
          </View>
        ) : (
          <Icon name="check" color={theme.success} />
        )
      }
    />
  );
}
