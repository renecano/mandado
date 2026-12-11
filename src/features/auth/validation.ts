const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

export function isValidEmail(input: string): boolean {
  return EMAIL_RE.test(normalizeEmail(input));
}

/** Deja solo dígitos y recorta a 6 (pegar "123 456" funciona). */
export function sanitizeOtp(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6);
}

export function isValidOtp(input: string): boolean {
  return /^\d{6}$/.test(input);
}

export function isValidDisplayName(input: string): boolean {
  const n = input.trim().length;
  return n >= 1 && n <= 40;
}
