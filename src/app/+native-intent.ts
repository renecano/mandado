import { appPathForUrl } from '@/features/households/links';

/** Al abrir la app por un enlace https de invitación se usa la misma pantalla que el esquema propio. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return appPathForUrl(path) ?? path;
}
