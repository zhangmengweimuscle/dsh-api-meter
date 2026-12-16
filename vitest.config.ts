/**
 * Package-local test project. Specs resolve `@deepseek-ai/*` through the
 * installed packages, exactly like the plugin's own runtime does — the
 * repository's source facade is not this package's resolution model.
 *
 * One alias is required: `@deepseek-ai/dsh-client-ui-primitives/client` is a
 * dynamic plugin row whose browser artifact is a module-loader closure bundle,
 * so tests point it at a small stand-in instead.
 *
 * Run from this directory: `pnpm exec vitest run`.
 *
 * @module dsh-api-meter/vitest.config
 */

import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const primitivesStub = fileURLToPath(new URL('./tests/stubs/primitives.ts', import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@deepseek-ai/dsh-client-ui-primitives/client': primitivesStub,
    },
  },
  test: {
    include: ['tests/**/*.spec.{ts,tsx}'],
  },
})
