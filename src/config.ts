/**
 * Plugin configuration: the schemastery schema the Loader validates against,
 * plus the explicit resolve step that re-judges every default and bound (a
 * programmatic composition can reach `apply` without schema normalization).
 *
 * @module dsh-api-meter/src/config
 */

import z from '@deepseek-ai/schemastery'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import type { PriceRule } from './shared.ts'

/** Environment variable naming the provider key by default. */
export const DEFAULT_API_KEY_ENV = 'DEEPSEEK_API_KEY'

/** Public DeepSeek API root, whose balances are reported in CNY. */
export const DEFAULT_BASE_URL = 'https://api.deepseek.com'

/** DeepSeek's account-balance endpoint, relative to the API root. */
export const DEFAULT_BALANCE_PATH = '/user/balance'

const MINUTE_MS = 60_000
const MAX_POLL_MS = 24 * 60 * MINUTE_MS

/**
 * A price rule as configured: the cache rate is optional and resolves to `0`,
 * so a deployment only states the rates its provider charges.
 */
export type PriceRuleInput = Omit<PriceRule, 'cacheRead'> & { readonly cacheRead?: number }

/** Plugin config as written in `cordis.yml`; every field has a default. */
export interface Config {
  /** Credential reference (environment-variable name) holding the provider key. */
  apiKeyEnv?: string
  /** Provider API root the balance endpoint hangs off. */
  baseURL?: string
  /** Balance endpoint path, resolved against {@link Config.baseURL}. */
  balancePath?: string
  /** Minimum interval between upstream balance reads (default one minute). */
  balancePollMs?: number
  /** Deadline for one balance read (default ten seconds). */
  balanceTimeoutMs?: number
  /** Rolling-counter file; `~` expands to the operating-system home. */
  persistPath?: string
  /** Delay before a changed counter reaches disk (default two seconds). */
  persistDebounceMs?: number
  /** Language of the report text (`zh` or `en`). */
  reportLocale?: 'zh' | 'en'
  /** Warn below this total balance; `0` disables the warning. */
  lowBalanceThreshold?: number
  /** Periodic one-line console status; `0` (default) disables it. */
  logIntervalMs?: number
  /** Display currency for the estimated cost. */
  currency?: string
  /** Maximum per-model rows reported. */
  byModelLimit?: number
  /** Cost per million tokens of each bucket, per model id. */
  prices?: PriceRuleInput[]
}

const priceRule: z<PriceRuleInput> = z.object({
  model: z.string().required(),
  input: z.number().min(0).required(),
  cacheRead: z.number().min(0).default(0),
  output: z.number().min(0).required(),
})

/** Schemastery schema exported for Loader validation. */
export const Config: z<Config> = z.object({
  apiKeyEnv: z.string().role('credential-ref').default(DEFAULT_API_KEY_ENV),
  baseURL: z.string().default(DEFAULT_BASE_URL),
  balancePath: z.string().default(DEFAULT_BALANCE_PATH),
  balancePollMs: z.number().step(1).min(1_000).max(MAX_POLL_MS).default(MINUTE_MS),
  balanceTimeoutMs: z.number().step(1).min(100).max(MINUTE_MS).default(10_000),
  persistPath: z.string().default(dshHomePath('api-meter', 'usage.json')),
  persistDebounceMs: z.number().step(1).min(0).max(MINUTE_MS).default(2_000),
  reportLocale: z.union(['zh', 'en']).default('zh'),
  lowBalanceThreshold: z.number().min(0).default(0),
  logIntervalMs: z.number().step(1).min(0).max(MAX_POLL_MS).default(0),
  currency: z.string().default('CNY'),
  byModelLimit: z.number().step(1).min(1).max(50).default(8),
  prices: z.array(priceRule).default([]),
})

/** Configuration after defaults and bounds have been applied. */
export interface ResolvedConfig {
  readonly apiKeyEnv: string
  readonly baseURL: string
  readonly balancePath: string
  readonly balancePollMs: number
  readonly balanceTimeoutMs: number
  readonly persistPath: string
  readonly persistDebounceMs: number
  readonly reportLocale: 'zh' | 'en'
  readonly lowBalanceThreshold: number
  readonly logIntervalMs: number
  readonly currency: string
  readonly byModelLimit: number
  readonly prices: readonly PriceRule[]
}

const CREDENTIAL_REF = /^[A-Za-z_][A-Za-z0-9_]*$/

/** Fail loud on a value the schema would have rejected. */
function requireInteger(value: number, name: string, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`api-meter: ${name} must be an integer from ${String(min)} through ${String(max)}`)
  }
  return value
}

/**
 * Resolve raw plugin config into validated facts.
 * @param config - raw config from the Loader or a programmatic composition.
 * @returns every field, with defaults applied.
 * @throws {Error} naming the first field that cannot be used.
 */
export function resolveConfig(config: Config = {}): ResolvedConfig {
  const apiKeyEnv = config.apiKeyEnv ?? DEFAULT_API_KEY_ENV
  if (!CREDENTIAL_REF.test(apiKeyEnv)) {
    throw new Error(`api-meter: apiKeyEnv "${apiKeyEnv}" is not a POSIX environment-variable name`)
  }
  const baseURL = config.baseURL ?? DEFAULT_BASE_URL
  const parsedBase = ((): URL => {
    try {
      return new URL(baseURL)
    } catch {
      throw new Error(`api-meter: baseURL "${baseURL}" is not an absolute URL`)
    }
  })()
  if (parsedBase.protocol !== 'http:' && parsedBase.protocol !== 'https:') {
    throw new Error(`api-meter: baseURL "${baseURL}" must use http or https`)
  }
  const balancePath = config.balancePath ?? DEFAULT_BALANCE_PATH
  if (!balancePath.startsWith('/') || balancePath.includes('?') || balancePath.includes('#')) {
    throw new Error(`api-meter: balancePath "${balancePath}" must be a path beginning with "/" and carry no query or fragment`)
  }
  const persistPath = config.persistPath ?? dshHomePath('api-meter', 'usage.json')
  if (persistPath.trim().length === 0) throw new Error('api-meter: persistPath must not be empty')
  const reportLocale = config.reportLocale ?? 'zh'
  if (reportLocale !== 'zh' && reportLocale !== 'en') {
    throw new Error('api-meter: reportLocale must be "zh" or "en"')
  }
  const currency = config.currency ?? 'CNY'
  if (currency.trim().length === 0) throw new Error('api-meter: currency must not be empty')
  const lowBalanceThreshold = config.lowBalanceThreshold ?? 0
  if (!Number.isFinite(lowBalanceThreshold) || lowBalanceThreshold < 0) {
    throw new Error('api-meter: lowBalanceThreshold must be a non-negative number')
  }
  const prices = config.prices ?? []
  for (const rule of prices) {
    if (rule.model.trim().length === 0) throw new Error('api-meter: every price rule needs a model id')
    for (const [bucket, amount] of Object.entries({
      input: rule.input, cacheRead: rule.cacheRead ?? 0, output: rule.output,
    })) {
      if (!Number.isFinite(amount) || amount < 0) {
        throw new Error(`api-meter: price rule "${rule.model}" has a negative or non-finite ${bucket}`)
      }
    }
  }
  return {
    apiKeyEnv,
    baseURL,
    balancePath,
    balancePollMs: requireInteger(config.balancePollMs ?? MINUTE_MS, 'balancePollMs', 1_000, MAX_POLL_MS),
    balanceTimeoutMs: requireInteger(config.balanceTimeoutMs ?? 10_000, 'balanceTimeoutMs', 100, MINUTE_MS),
    persistPath,
    persistDebounceMs: requireInteger(config.persistDebounceMs ?? 2_000, 'persistDebounceMs', 0, MINUTE_MS),
    reportLocale,
    lowBalanceThreshold,
    logIntervalMs: requireInteger(config.logIntervalMs ?? 0, 'logIntervalMs', 0, MAX_POLL_MS),
    currency,
    byModelLimit: requireInteger(config.byModelLimit ?? 8, 'byModelLimit', 1, 50),
    prices: prices.map(rule => ({ ...rule, cacheRead: rule.cacheRead ?? 0 })),
  }
}
