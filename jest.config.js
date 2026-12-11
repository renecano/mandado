module.exports = {
  preset: 'jest-expo',
  testTimeout: 30000,
  testPathIgnorePatterns: ['/node_modules/', '/e2e/', '/scripts/'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
};
