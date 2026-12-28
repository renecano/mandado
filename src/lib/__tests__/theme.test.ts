import { categoryColor } from '@/features/items/categoryLook';
import { CATEGORIES } from '@/features/items/model';

import { AVATAR_COLORS, darkTheme, lightTheme, MIN_TOUCH } from '../theme';

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('contraste (WCAG AA ≥ 4.5:1)', () => {
  it.each([
    ['claro', lightTheme],
    ['oscuro', darkTheme],
  ])('tema %s', (_name, th) => {
    expect(contrast(th.text, th.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.text, th.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.textMuted, th.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.textMuted, th.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.onPrimary, th.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.danger, th.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.success, th.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.onPrimary, th.danger)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.primary, th.primarySoft)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.primary, th.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.onAccentSoft, th.accentSoft)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.danger, th.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['claro', lightTheme],
    ['oscuro', darkTheme],
  ])('tema %s: los contornos de campos y botones llegan a 3:1 (WCAG 1.4.11)', (_name, th) => {
    expect(contrast(th.borderStrong, th.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(th.borderStrong, th.surface)).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ['claro', lightTheme, false],
    ['oscuro', darkTheme, true],
  ])('tema %s: los íconos de categoría llegan a 3:1', (_name, th, dark) => {
    for (const c of CATEGORIES) {
      expect(contrast(categoryColor(c, dark), th.background)).toBeGreaterThanOrEqual(3);
      expect(contrast(categoryColor(c, dark), th.surface)).toBeGreaterThanOrEqual(3);
    }
  });

  it('la inicial blanca se lee sobre todos los colores de avatar', () => {
    for (const c of AVATAR_COLORS) expect(contrast('#FFFFFF', c)).toBeGreaterThanOrEqual(4.5);
  });

  it('el área táctil mínima es 44 pt', () => {
    expect(MIN_TOUCH).toBeGreaterThanOrEqual(44);
  });
});
