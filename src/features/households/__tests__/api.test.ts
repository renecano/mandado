import { isValidName } from '../api';

describe('isValidName', () => {
  it.each([
    ['Casa', true],
    ['  Depa  ', true],
    ['', false],
    ['   ', false],
    ['x'.repeat(60), true],
    ['x'.repeat(61), false],
  ])('%p → %p', (input, expected) => {
    expect(isValidName(input)).toBe(expected);
  });
});
