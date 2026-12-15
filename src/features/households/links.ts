/**
 * Enlaces de invitación. Dos formas:
 *  - `mandado://invite/CODE`: esquema propio; solo funciona con la app instalada.
 *  - `https://<dominio>/mandado/invitar/CODE`: App Link; abre la app si está instalada y, si no,
 *    una página con el código (ver web/mandado/invitar/index.html).
 * El dominio es opcional (`EXPO_PUBLIC_INVITE_WEB_BASE`): sin él solo se comparte el esquema propio,
 * para no mandar un enlace que todavía no existe.
 */

export const INVITE_WEB_PATH = '/mandado/invitar';

const CODE = '[A-HJ-NP-Z2-9]{6}';

export function webInviteLink(base: string, code: string): string {
  return `${base.replace(/\/+$/, '')}${INVITE_WEB_PATH}/${code}`;
}

/** Código de un enlace de invitación (esquema propio o https del dominio de la app), o null. */
export function codeFromInviteUrl(url: string): string | null {
  const text = url.trim();
  const own = new RegExp(`^mandado://invite/(${CODE})/?$`, 'i').exec(text);
  const web = new RegExp(`^https://[^/?#]+${INVITE_WEB_PATH}/(${CODE})/?(?:[?#].*)?$`, 'i').exec(
    text,
  );
  const code = own?.[1] ?? web?.[1];
  return code ? code.toUpperCase() : null;
}

/** Ruta interna de la app para un enlace entrante; null si no es una invitación. */
export function appPathForUrl(url: string): string | null {
  const code = codeFromInviteUrl(url);
  return code ? `/invite/${code}` : null;
}
