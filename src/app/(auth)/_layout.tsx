import { Stack } from 'expo-router';

// Sin esto Expo Router elegía `verify` como pantalla inicial: sin correo y sin forma de salir.
export const unstable_settings = { anchor: 'sign-in' };

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="sign-in" />
      <Stack.Screen name="verify" />
    </Stack>
  );
}
