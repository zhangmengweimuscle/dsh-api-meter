/**
 * Two artifacts, one package:
 *
 * - `lib/index.js` — the Node half the profile's Loader imports. DSH packages
 *   stay external: the plugin must share the host's exact module instances
 *   (services, brands, event names), never a bundled copy.
 * - `lib/client.js` — the browser half. It is a closure-factory artifact that
 *   registers itself through `window.__ModuleLoader__`, so it keeps the shared
 *   platform modules (React and the UI primitives) external and inlines only
 *   its own code and the wire contract.
 *
 * @module dsh-api-meter/tsdown.config
 */

import { defineConfig } from 'tsdown'

/**
 * Shared module-table specifiers the browser half resolves through the loader.
 *
 * Since DSH 0.2.3-alpha.2 `ui-slots`, `ui-primitives` and `ui-dockkit` are
 * dynamic plugin rows whose values are imported through `<package>/client`;
 * the module table normalizes that suffix back to the row id, so both spellings
 * are listed here to keep the bundle's `require` calls exact.
 */
const CLIENT_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-slots/client',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-primitives/client',
  '@deepseek-ai/dsh-client-ui-dockkit',
  '@deepseek-ai/dsh-client-ui-dockkit/client',
]

const requestedFromLoader = (specifier: string): boolean => CLIENT_EXTERNALS.includes(specifier)

export default defineConfig([
  {
    name: 'dsh-api-meter',
    entry: { index: 'src/index.ts' },
    outDir: 'lib',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: false,
    clean: false,
    sourcemap: false,
    deps: { neverBundle: [/^@deepseek-ai\//, /^node:/] },
  },
  {
    name: 'dsh-api-meter/client',
    entry: { client: 'src/client/index.ts' },
    outDir: 'lib',
    format: 'cjs',
    platform: 'browser',
    target: 'es2024',
    dts: false,
    clean: false,
    sourcemap: false,
    deps: {
      neverBundle: CLIENT_EXTERNALS,
      alwaysBundle: (specifier: string) => !requestedFromLoader(specifier),
    },
    outputOptions: {
      entryFileNames: 'client.js',
      banner: 'window.__ModuleLoader__.load({ id: "dsh-api-meter", factory: (require) => {',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
      footer: 'return module.exports; } });',
    },
  },
])
