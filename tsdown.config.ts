/**
 * Two artifacts, one package:
 *
 * - `lib/index.js` — the Node half the profile's Loader imports. DSH packages
 *   stay external: the plugin must share the host's exact module instances
 *   (services, brands, event names), never a bundled copy.
 * - `lib/client.js` — the browser half. It is a closure-factory artifact that
 *   registers itself through `window.__ModuleLoader__`, so it keeps the shared
 *   platform baseline modules (React) external and inlines only its own code,
 *   the wire contract, and the plugin-owned icons and popover controls.
 *
 * @module dsh-api-meter/tsdown.config
 */

import { defineConfig } from 'tsdown'

/**
 * Shared baseline module-table specifiers the browser half resolves through the
 * loader. The plugin owns its icons and popover controls, so it requests no
 * DSH Client package at runtime.
 */
const CLIENT_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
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
