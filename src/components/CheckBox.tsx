import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/lib/theme';

import { Icon } from './Icon';

/** Dibujo de la casilla; el rol y el nombre los pone el botón que la contiene. */
export function CheckBox({ checked }: { checked: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.box,
        {
          borderColor: checked ? theme.primary : theme.borderStrong,
          backgroundColor: checked ? theme.primary : 'transparent',
        },
      ]}
    >
      {checked ? <Icon name="check" color={theme.onPrimary} size={17} strokeWidth={3} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 26,
    height: 26,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
