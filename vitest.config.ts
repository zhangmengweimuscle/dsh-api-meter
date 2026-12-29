/**
 * Package-local test project. Specs resolve `@deepseek-ai/*` through the
 * installed packages, exactly like the plugin's own runtime does — the
 * repository's source facade is not this package's resolution model.
 *
 * Run from this directory: `pnpm exec vitest run`.
 *
 * @module dsh-api-meter/vitest.config
 */

import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.{ts,tsx}'],
  },
})
