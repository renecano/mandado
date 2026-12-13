import { type Href, router } from 'expo-router';

/** Regresa; si la pantalla se abrió sin historial (enlace o recarga), va a `fallback`. */
export function goBack(fallback: Href = '/'): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
