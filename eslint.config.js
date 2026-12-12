import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // upload-*.mjs at the root: old local one-offs, gitignored
  globalIgnores(['dist', 'public/emulatorjs', '**/.wrangler', 'upload-*.mjs']),
  {
    files: ['**/*.{js,jsx,mjs}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      // `motion` is used only as <motion.div> — core no-unused-vars can't see JSX member use
      'no-unused-vars': ['error', { varsIgnorePattern: '^([A-Z_]|motion$)' }],
      // t() is the translator (src/i18n.js) — a local `t` would silently break every string after it
      'no-restricted-syntax': ['error', { selector: "VariableDeclarator[id.name='t'], ArrowFunctionExpression > Identifier.params[name='t']", message: 'Do not name a variable `t` — it shadows the translator t() from src/i18n.js' }],
    },
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['api/**/*.js', 'edge/**/*.js', 'functions/**/*.js'],
    languageOptions: { globals: { ...globals.serviceworker, HTMLRewriter: 'readonly' } },
  },
])
