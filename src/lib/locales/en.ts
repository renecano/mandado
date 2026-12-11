import type { TranslationKey } from '../i18n';

// Estructura lista para inglés: se traduce cuando haga falta; lo que falte cae a es-MX.
export const en: Partial<Record<TranslationKey, string>> = {
  'app.name': 'Mandado',
  'common.continue': 'Continue',
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'auth.title': 'Sign in to Mandado',
  'auth.email': 'Email',
  'auth.sendCode': 'Send code',
};
