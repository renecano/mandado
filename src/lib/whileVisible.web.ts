/** Lo que puede tardar en subir lo último que se escribió antes de guardar el teléfono. */
const GRACE_MS = 20_000;
/** Con menos tiempo que esto fuera de la app, la conexión sigue sirviendo. */
const SHORT_MS = 3_000;

/**
 * Pausa la sincronización cuando la app queda en segundo plano y la retoma al volver. iOS congela la
 * página y la conexión muere sin avisar; además, una pestaña olvidada mantendría despierta la base.
 */
export function whileVisible(resume: () => void, pause: () => void): () => void {
  let hiddenAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onChange = () => {
    clearTimeout(timer);
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      timer = setTimeout(pause, GRACE_MS);
    } else if (hiddenAt && Date.now() - hiddenAt > SHORT_MS) {
      hiddenAt = 0;
      resume();
    }
  };
  document.addEventListener('visibilitychange', onChange);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onChange);
  };
}
