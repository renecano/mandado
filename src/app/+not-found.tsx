import { Redirect } from 'expo-router';

/** Un enlace que no existe lleva al inicio (o a iniciar sesión), no a una pantalla sin salida. */
export default function NotFound() {
  return <Redirect href="/" />;
}
