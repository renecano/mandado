import { Stack } from 'expo-router';

import { UndoProvider } from '@/features/undo/UndoProvider';

// Al entrar por un enlace directo, el inicio queda debajo y se puede volver a él.
export const unstable_settings = { anchor: 'index' };

export default function AppLayout() {
  return (
    <UndoProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
      </Stack>
    </UndoProvider>
  );
}
