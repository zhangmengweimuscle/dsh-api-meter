/**
 * Wire contract shared by the host and browser halves of `dsh-api-meter`.
 *
 * Both halves import this module directly, so each build inlines one copy.
 * Nothing here may carry a runtime singleton, a Cordis service, or a Node
 * builtin: this file is data shapes plus one route constant.
 *
 * @module dsh-api-meter/src/shared
 */

/**
 * Exact pathname of the host status route.
 *
 * It lives on the composition's shared `/api` channel, so the connection
 * carrier applies its Host/Origin fence and browser-session authentication
 * before the plugin's handler runs — the plugin never touches trust itself.
 * The path is a cross-half contract (the browser half fetches exactly this),
 * which is why it is not a configuration field.
 */
export const DEFAULT_STATUS_ROUTE = '/api/api-meter.status'

/** Provider currency amount charged per one million tokens of one bucket. */
export interface PriceRule {
  /** Provider model id this rule prices. */
  readonly model: string
  /** Uncached prompt tokens per million. */
  readonly input: number
  /** Prompt tokens served from the provider cache per million. */
  readonly cacheRead: number
  /** Completion tokens per million. */
  readonly output: number
}

/** Disjoint token buckets accumulated over one accounting scope. */
export interface TokenTotals {
  /** Model attempts that reported usage. */
  readonly requests: number
  /** Uncached prompt tokens. */
  readonly inputTokens: number
  /** Prompt tokens read from the provider cache. */
  readonly cacheReadTokens: number
  /** Prompt tokens written to the provider cache. */
  readonly cacheWriteTokens: number
  /** Completion tokens. */
  readonly outputTokens: number
  /** Reasoning subset of the completion (provider-reported). */
  readonly reasoningTokens: number
  /** Provider-reported total when available, else the bucket sum. */
  readonly totalTokens: number
}

/** Accumulated totals attributed to one provider/model route. */
export interface ModelTotals {
  readonly provider: string
  readonly model: string
  readonly totals: TokenTotals
}

/** Estimated cost of the accounted traffic under the configured price table. */
export interface CostEstimate {
  /** Display currency from configuration. */
  readonly currency: string
  readonly amount: number
  /** Model ids that consumed tokens but matched no price rule. */
  readonly unpricedModels: readonly string[]
}

/** Token traffic the host plugin has observed since it started counting. */
export interface AccountingView {
  /** Counted model attempts. */
  readonly requests: number
  /** Epoch milliseconds of the first counted attempt (or plugin load). */
  readonly since: number
  /** Epoch milliseconds of the most recent counted attempt. */
  readonly lastActivityAt?: number
  readonly totals: TokenTotals
  /** Per-route totals, most tokens first, capped by configuration. */
  readonly byModel: readonly ModelTotals[]
  /** Tokens billed during the trailing minute. */
  readonly tokensPerMinute: number
  /** Absent while the configured price table is empty. */
  readonly cost?: CostEstimate
}

/** One balance line exactly as the provider reports it. */
export interface BalanceLine {
  readonly currency: string
  readonly total: string
  readonly granted: string
  readonly toppedUp: string
}

/** Provider balance as the panel renders it. */
export type BalanceView =
  | { readonly state: 'pending' }
  | { readonly state: 'unconfigured'; readonly message: string }
  | { readonly state: 'error'; readonly message: string; readonly fetchedAt?: number }
  | {
    readonly state: 'ok'
    readonly isAvailable: boolean
    readonly lines: readonly BalanceLine[]
    readonly fetchedAt: number
  }

/** Complete payload of the host status route. */
export interface MeterStatus {
  readonly generatedAt: number
  readonly route: string
  readonly accounting: AccountingView
  readonly balance: BalanceView
}
