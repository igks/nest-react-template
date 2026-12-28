import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// client/ and server/ are built and deployed separately and only talk over HTTP.
// Matches relative paths into the other folder and its npm workspace name.
function noImportsFrom(folder, ...otherSyntax) {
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
      ...otherSyntax,
    ],
  };
}

const htmlNames =
  '/^(dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML)$/';
const noRawHtml = {
  selector: [
    `JSXAttribute[name.name=${htmlNames}]`,
    `Property[key.name=${htmlNames}]`,
    `Property[key.value=${htmlNames}]`,
    `MemberExpression[property.name=${htmlNames}]`,
    `MemberExpression[property.value=${htmlNames}]`,
  ].join(', '),
  message: 'Do not put raw HTML in the page. Let React render it.',
};

const browserStorage = ['localStorage', 'sessionStorage'];
const storageMessage = 'Any script in the page can read browser storage.';
const noBrowserStorage = {
  'no-restricted-globals': [
    'error',
    ...browserStorage.map((name) => ({ name, message: storageMessage })),
  ],
  'no-restricted-properties': [
    'error',
    ...browserStorage.map((property) => ({
      property,
      message: storageMessage,
    })),
  ],
};

export default defineConfig([
  globalIgnores(['**/dist/', '**/coverage/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: [
      '{deploy,e2e,scripts,server}/**/*.{js,cjs,ts}',
      '**/*.config.{js,ts}',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['e2e/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['client/src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['client/**'],
    rules: {
      ...noImportsFrom('server', noRawHtml),
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    files: ['client/**'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: noBrowserStorage,
  },
  { files: ['server/**'], rules: noImportsFrom('client') },
  prettier,
]);
