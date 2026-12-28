/** App web (ADR 0013): diálogos del navegador y funcionamiento sin conexión. */
import './webDialog';

if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('[sw]', e));
}
// Pide que el navegador no borre la lista guardada cuando le falte espacio.
void navigator.storage?.persist?.().catch(() => undefined);
