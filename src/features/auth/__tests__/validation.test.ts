import { avatarInitial } from '../avatar';
import {
  isValidDisplayName,
  isValidEmail,
  isValidOtp,
  normalizeEmail,
  sanitizeOtp,
} from '../validation';

describe('validation', () => {
  it('normaliza correos', () => {
    expect(normalizeEmail('  Ana@Correo.MX ')).toBe('ana@correo.mx');
  });

  it.each([
    ['ana@correo.mx', true],
    ['  ana@correo.mx  ', true],
    ['ana@correo', false],
    ['ana correo@x.mx', false],
    ['', false],
    ['@x.mx', false],
  ])('correo %p → %p', (input, expected) => {
    expect(isValidEmail(input)).toBe(expected);
  });

  it('sanea el código OTP', () => {
    expect(sanitizeOtp('123 456')).toBe('123456');
    expect(sanitizeOtp('12a3b4c5d6e7')).toBe('123456');
    expect(sanitizeOtp('')).toBe('');
  });

  it('valida el código OTP', () => {
    expect(isValidOtp('123456')).toBe(true);
    expect(isValidOtp('12345')).toBe(false);
    expect(isValidOtp('1234567')).toBe(false);
    expect(isValidOtp('12345a')).toBe(false);
  });

  it('valida el nombre visible', () => {
    expect(isValidDisplayName('Ana')).toBe(true);
    expect(isValidDisplayName('   ')).toBe(false);
    expect(isValidDisplayName('x'.repeat(40))).toBe(true);
    expect(isValidDisplayName('x'.repeat(41))).toBe(false);
  });
});

describe('avatarInitial', () => {
  it('toma la inicial en mayúscula', () => {
    expect(avatarInitial('ana')).toBe('A');
    expect(avatarInitial('  éric')).toBe('É');
  });
  it('maneja emoji y vacío', () => {
    expect(avatarInitial('😀 fiesta')).toBe('😀');
    expect(avatarInitial('')).toBe('?');
  });
});
