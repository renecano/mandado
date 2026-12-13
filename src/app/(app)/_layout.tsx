import { Stack } from 'expo-router';

import { UndoProvider } from '@/features/undo/UndoProvider';

export default function AppLayout() {
  return (
    <UndoProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </UndoProvider>
  );
}
