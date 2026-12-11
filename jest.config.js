module.exports = {
  preset: 'jest-expo',
  testPathIgnorePatterns: ['/node_modules/', '/e2e/', '/scripts/'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
};
