const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettier = require('eslint-config-prettier/flat');

module.exports = defineConfig([
  expoConfig,
  prettier,
  // Las Edge Functions corren en Deno (imports npm: y globales propios); se revisan con `deno check`.
  {
    ignores: [
      'dist/*',
      'dist-demo/*',
      'pwa/.vercel/*',
      '.expo/*',
      'node_modules/*',
      'coverage/*',
      'supabase/functions/*/index.ts',
    ],
  },
]);
