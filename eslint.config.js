import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/** Which folders a folder must not import from. The rules know nothing about network or screen. */
const boundary = (files, forbidden) => ({
  files,
  ignores: ['**/tests/**'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [{ group: forbidden, message: 'This import crosses an architecture boundary.' }],
      },
    ],
  },
});

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'data', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  reactHooks.configs.flat.recommended,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      complexity: ['error', 20],
      // node:test awaits its tests itself.
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', package: 'node:test', name: ['test'] }] },
      ],
      '@typescript-eslint/no-confusing-void-expression': [
        'error',
        { ignoreArrowShorthand: true, ignoreVoidReturningFunctions: true },
      ],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  { files: ['**/*.{js,mjs}'], extends: [tseslint.configs.disableTypeChecked] },
  boundary(['src/game/**'], ['**/server/**', '**/web/**', '**/shared/**', 'node:*', 'react']),
  boundary(['src/shared/**'], ['**/server/**', '**/web/**', 'node:*', 'react', 'zod']),
  boundary(['src/web/**'], ['**/server/**', 'node:*', 'zod', '**/game/engine*', '**/game/bot*']),
  boundary(['src/server/**'], ['**/web/**', 'react']),
);
