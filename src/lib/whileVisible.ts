/** Solo hace falta en la app web (whileVisible.web.ts); en Android el sistema ya lo resuelve. */
export function whileVisible(_resume: () => void, _pause: () => void): () => void {
  return () => undefined;
}
