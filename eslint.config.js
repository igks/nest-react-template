import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// client/ and server/ are built and deployed separately and only talk over HTTP.
// Matches relative paths into the other folder and its npm workspace name.
function noImportsFrom(folder, ...moreSyntax) {
  const path = `^(\\.\\./)*${folder}(/|$)`;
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
      ...moreSyntax,
    ],
  };
}

const htmlSinks =
  '/^(dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|srcdoc|srcDoc)$/';
const noHtmlFromText = [
  `JSXAttribute[name.name=${htmlSinks}]`,
  `MemberExpression[property.name=${htmlSinks}]`,
  `MemberExpression[property.value=${htmlSinks}]`,
  `Property[key.name=${htmlSinks}]`,
  `Property[key.value=${htmlSinks}]`,
].map((selector) => ({
  selector,
  message: 'Do not turn text into HTML; it allows cross-site scripting.',
}));

const noComputedLinks = {
  selector:
    'JSXOpeningElement[name.name="a"] > JSXAttribute[name.name="href"] > JSXExpressionContainer',
  message: 'Use SafeLink, which refuses "javascript:" URLs.',
};

const browserStorage = ['localStorage', 'sessionStorage'];
const noStorage = 'Browser storage can be read by any script in the page.';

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
  {
    files: ['client/**'],
    rules: {
      ...noImportsFrom('server', ...noHtmlFromText, noComputedLinks),
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-globals': [
        'error',
        ...browserStorage.map((name) => ({ name, message: noStorage })),
      ],
      'no-restricted-properties': [
        'error',
        ...browserStorage.map((property) => ({ property, message: noStorage })),
      ],
    },
  },
  {
    files: ['client/src/lib/SafeLink.tsx'],
    rules: noImportsFrom('server', ...noHtmlFromText),
  },
  {
    files: ['client/**/*.test.tsx'],
    rules: { 'no-restricted-globals': 'off' },
  },
  { files: ['server/**'], rules: noImportsFrom('client') },
  prettier,
]);
