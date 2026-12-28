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
  { ignores: ['dist', 'data', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  reactHooks.configs.flat.recommended,
  { languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  boundary(['src/game/**'], ['**/server/**', '**/web/**', '**/shared/**', 'node:*', 'react']),
  boundary(['src/shared/**'], ['**/server/**', '**/web/**', 'node:*', 'react', 'zod']),
  boundary(['src/web/**'], ['**/server/**', 'node:*', 'zod', '**/game/engine*', '**/game/bot*']),
  boundary(['src/server/**'], ['**/web/**', 'react']),
);
