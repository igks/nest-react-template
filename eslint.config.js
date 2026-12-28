import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// client/ and server/ are built and deployed separately and only talk over HTTP.
// Matches relative paths into the other folder and its npm workspace name.
function noImportsFrom(folder) {
  const path = `^(@/)?(\\.\\./)*${folder}(/|$)`;
  const message = `Do not import between client/ and server/ (found: ${folder}/).`;
  return {
    'no-restricted-imports': [
      'error',
      { patterns: [{ regex: path, message }] },
    ],
    'no-restricted-syntax': [
      'error',
      {
        // In a selector, "/" would end the regular expression.
        selector: `ImportExpression[source.value=/${path.replaceAll('/', '\\u002F')}/]`,
        message,
      },
    ],
  };
}

export default defineConfig([
  globalIgnores(['**/dist/', '**/coverage/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['server/**/*.{js,ts}', '**/*.config.{js,ts}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['client/src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
  },
  { files: ['client/**'], rules: noImportsFrom('server') },
  { files: ['server/**'], rules: noImportsFrom('client') },
  prettier,
]);
