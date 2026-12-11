import { formatAmount, formatQuantity, parseQuantity } from '../format';

describe('format', () => {
  it('formatea cantidades', () => {
    expect(formatQuantity(2)).toBe('2');
    expect(formatQuantity(1.5)).toBe('1.5');
    expect(formatQuantity(0.25)).toBe('0.25');
    expect(formatAmount(2, 'l')).toBe('2 l');
    expect(formatAmount(3, 'paquete')).toBe('3 paq');
  });

  it.each([
    ['2', 2],
    ['1,5', 1.5],
    [' 0.25 ', 0.25],
    ['0', null],
    ['-1', null],
    ['abc', null],
    ['', null],
    ['1.23456', 1.235],
  ])('parseQuantity(%p) → %p', (input, expected) => {
    expect(parseQuantity(input)).toBe(expected);
  });
});
