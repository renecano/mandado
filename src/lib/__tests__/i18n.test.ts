import { getLocale, setLocale, t } from '../i18n';

describe('i18n', () => {
  afterEach(() => setLocale('es-MX'));

  it('usa es-MX por defecto', () => {
    expect(getLocale()).toBe('es-MX');
    expect(t('auth.sendCode')).toBe('Enviar código');
  });

  it('sustituye parámetros', () => {
    expect(t('auth.codeSubtitle', { email: 'a@b.mx' })).toContain('a@b.mx');
  });

  it('deja el marcador si falta el parámetro', () => {
    expect(t('auth.resendIn')).toContain('{seconds}');
  });

  it('cambia a inglés y cae a es-MX cuando falta una clave', () => {
    setLocale('en');
    expect(t('auth.sendCode')).toBe('Send code');
    expect(t('auth.wrongCode')).toBe('Código incorrecto o vencido.');
  });
});
