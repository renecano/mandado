import { es } from './locales/es-MX';
import { en } from './locales/en';

export type Locale = 'es-MX' | 'en';
export type TranslationKey = keyof typeof es;

const dictionaries: Record<Locale, Partial<Record<TranslationKey, string>>> = {
  'es-MX': es,
  en,
};

let current: Locale = 'es-MX';

export function setLocale(locale: Locale): void {
  current = locale;
}

export function getLocale(): Locale {
  return current;
}

/**
 * Traduce una clave. Si falta en el idioma actual cae a es-MX (idioma por defecto).
 * Los parámetros se marcan como `{nombre}`.
 */
export function t(key: TranslationKey, params?: Record<string, string | number>): string {
  const template = dictionaries[current][key] ?? es[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}
