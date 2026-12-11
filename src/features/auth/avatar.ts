/** Inicial en mayúscula para el avatar; "?" si no hay nombre. */
export function avatarInitial(displayName: string): string {
  const first = Array.from(displayName.trim())[0];
  return first ? first.toLocaleUpperCase('es-MX') : '?';
}
