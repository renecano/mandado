import { View } from 'react-native';

import { Text } from './Text';
import { Bag } from './Weave';

/** Pantalla sin contenido: qué falta y cómo empezar. */
export function Empty({ children }: { children: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 16, paddingVertical: 36, paddingHorizontal: 24 }}>
      <Bag size={88} />
      <Text tone="textMuted" style={{ textAlign: 'center', maxWidth: 300 }}>
        {children}
      </Text>
    </View>
  );
}
