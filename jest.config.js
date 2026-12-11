module.exports = {
  preset: 'jest-expo',
  testTimeout: 30000,
  testPathIgnorePatterns: ['/node_modules/', '/e2e/', '/scripts/', '\\.node-test\\.ts$'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
};
