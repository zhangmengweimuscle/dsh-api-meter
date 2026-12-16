/**
 * Token-traffic accounting: a pure fold over durable session events plus the
 * rolling counter the host half keeps in memory and persists.
 *
 * Every counted unit is one *billed model attempt*. A settled attempt reaches
 * the log either as `assistant/message` (the assembled message carries its
 * usage) or as `assistant/attempt` (a failed, retried, or cancelled attempt
 * that committed no surface message yet may still have been billed). The two
 * events are mutually exclusive per attempt, so counting both never double
 * counts; the `llm/retry-started` boundary that opens the next attempt is the
 * only other lifecycle fact this fold would need, and it is not required to
 * avoid overlap.
 *
 * @module dsh-api-meter/src/accounting
 */

import { lastAssistantStreamChunk } from '@deepseek-ai/dsh-llm/assistant-stream'
import type { TokenUsage } from '@deepseek-ai/dsh-llm/types'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'
import type { AccountingView, CostEstimate, ModelTotals, PriceRule, TokenTotals } from './shared.ts'

/** Model attributed to an attempt whose route the log does not carry. */
export const UNATTRIBUTED_MODEL = '(unattributed)'

/** Trailing window the burn rate is measured over. */
const RATE_WINDOW_MS = 60_000

/** Hard cap on retained rate samples, so a busy host cannot grow the window. */
const RATE_WINDOW_SAMPLES = 4_096

/** One counted model attempt distilled from a durable session event. */
export interface AttemptRecord {
  /** Epoch milliseconds the event was observed. */
  readonly at: number
  /** Provider route, empty when the log carries no attribution. */
  readonly provider: string
  /** Provider model id, {@link UNATTRIBUTED_MODEL} when unknown. */
  readonly model: string
  readonly usage: TokenUsage
}

/** Persisted counter shape; opaque to readers apart from these fields. */
export interface PersistedLedger {
  readonly version: 1
  readonly since: number
  readonly lastActivityAt?: number
  readonly totals: TokenTotals
  readonly byModel: readonly ModelTotals[]
}

/** A count a provider may legitimately report: a non-negative safe integer. */
function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

/** Zeroed totals. */
export function emptyTotals(): TokenTotals {
  return {
    requests: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
  }
}

/**
 * Normalize one provider usage report into disjoint buckets.
 * @param usage - provider-reported usage, however malformed.
 * @returns the buckets, or undefined when a required count is unusable.
 */
export function totalsOf(usage: TokenUsage): TokenTotals | undefined {
  const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens } = usage
  if (!isCount(inputTokens) || !isCount(outputTokens)) return undefined
  for (const optional of [cacheReadTokens, cacheWriteTokens, reasoningTokens]) {
    if (optional !== undefined && !isCount(optional)) return undefined
  }
  const cacheRead = cacheReadTokens ?? 0
  const cacheWrite = cacheWriteTokens ?? 0
  const prompt = inputTokens + cacheRead + cacheWrite
  const bucketSum = prompt + outputTokens
  const reported = usage.totalTokens
  const totalTokens = isCount(reported) && reported >= bucketSum ? reported : bucketSum
  if (!Number.isSafeInteger(totalTokens)) return undefined
  return {
    requests: 1,
    inputTokens,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
    outputTokens,
    reasoningTokens: reasoningTokens ?? 0,
    totalTokens,
  }
}

/**
 * Add one attempt's buckets to a running total.
 * @param left - accumulated totals.
 * @param right - buckets to add.
 * @returns a fresh total.
 */
export function addTotals(left: TokenTotals, right: TokenTotals): TokenTotals {
  return {
    requests: left.requests + right.requests,
    inputTokens: left.inputTokens + right.inputTokens,
    cacheReadTokens: left.cacheReadTokens + right.cacheReadTokens,
    cacheWriteTokens: left.cacheWriteTokens + right.cacheWriteTokens,
    outputTokens: left.outputTokens + right.outputTokens,
    reasoningTokens: left.reasoningTokens + right.reasoningTokens,
    totalTokens: left.totalTokens + right.totalTokens,
  }
}

/** The usage a compact assistant stream reports last, when any. */
function streamUsage(event: SessionEvent): TokenUsage | undefined {
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return undefined
  return lastAssistantStreamChunk(event.data.stream, 'usage')?.usage
}

/**
 * Distill one durable session event into a billable attempt.
 *
 * Usage is read from the event payload first and from its embedded stream
 * second, mirroring the token meter: the assembled message carries the
 * authoritative report when the adapter supplied one, and a stream-only
 * report still counts because the request was sent.
 * @param event - any session event.
 * @param at - observation time in epoch milliseconds.
 * @returns the attempt, or undefined for an event that bills nothing.
 */
export function attemptOf(event: SessionEvent, at: number): AttemptRecord | undefined {
  if (event.type === 'assistant/message') {
    const usage = event.data.usage ?? streamUsage(event)
    if (usage === undefined) return undefined
    const { provider, model } = event.data.message.source
    return {
      at,
      provider,
      model: model.length > 0 ? model : UNATTRIBUTED_MODEL,
      usage,
    }
  }
  if (event.type === 'assistant/attempt') {
    const usage = streamUsage(event)
    if (usage === undefined) return undefined
    return { at, provider: '', model: UNATTRIBUTED_MODEL, usage }
  }
  return undefined
}

/**
 * Estimate the cost of per-route totals.
 * @param byModel - per-route totals.
 * @param prices - configured rules, matched by exact model id.
 * @param currency - display currency.
 * @returns the estimate, or undefined while no rule is configured.
 */
export function estimateCost(
  byModel: readonly ModelTotals[],
  prices: readonly PriceRule[],
  currency: string,
): CostEstimate | undefined {
  if (prices.length === 0) return undefined
  const byId = new Map(prices.map(rule => [rule.model, rule]))
  let amount = 0
  const unpriced: string[] = []
  for (const entry of byModel) {
    const rule = byId.get(entry.model)
    if (rule === undefined) {
      if (entry.totals.totalTokens > 0) unpriced.push(entry.model)
      continue
    }
    amount += (
      entry.totals.inputTokens * rule.input
      + entry.totals.cacheReadTokens * rule.cacheRead
      + entry.totals.outputTokens * rule.output
    ) / 1_000_000
  }
  return { currency, amount, unpricedModels: unpriced }
}

/** Mutable per-route accumulator keyed by `provider\0model`. */
interface RouteAccumulator {
  provider: string
  model: string
  totals: TokenTotals
}

/** Inputs {@link MeterLedger.snapshot} needs from configuration. */
export interface SnapshotOptions {
  readonly prices: readonly PriceRule[]
  readonly currency: string
  readonly byModelLimit: number
}

/**
 * The rolling token counter.
 *
 * One instance owns the host plugin's accounting state for the life of the
 * plugin: totals, per-route attribution, and the trailing one-minute sample
 * window the burn rate reads.
 */
export class MeterLedger {
  private totals = emptyTotals()
  private readonly routes = new Map<string, RouteAccumulator>()
  private readonly window: { at: number; tokens: number }[] = []
  private requestCount = 0
  private lastActivityAt: number | undefined

  /**
   * @param since - epoch milliseconds the counter starts describing.
   */
  constructor(readonly since: number) {}

  /** Count one attempt; malformed usage is ignored rather than throwing. */
  record(attempt: AttemptRecord): void {
    const buckets = totalsOf(attempt.usage)
    if (buckets === undefined) return
    this.requestCount += 1
    this.lastActivityAt = attempt.at
    this.totals = addTotals(this.totals, buckets)
    const key = `${attempt.provider}\u0000${attempt.model}`
    const route = this.routes.get(key)
    if (route === undefined) {
      this.routes.set(key, { provider: attempt.provider, model: attempt.model, totals: buckets })
    } else {
      route.totals = addTotals(route.totals, buckets)
    }
    this.window.push({ at: attempt.at, tokens: buckets.totalTokens })
    this.trimWindow(attempt.at)
  }

  /** Drop samples outside the rate window and bound the retained count. */
  private trimWindow(now: number): void {
    const cutoff = now - RATE_WINDOW_MS
    let drop = 0
    while (drop < this.window.length && (this.window[drop]?.at ?? now) < cutoff) drop += 1
    if (drop > 0) this.window.splice(0, drop)
    if (this.window.length > RATE_WINDOW_SAMPLES) {
      this.window.splice(0, this.window.length - RATE_WINDOW_SAMPLES)
    }
  }

  /** Tokens billed during the trailing minute. */
  private rate(now: number): number {
    this.trimWindow(now)
    let tokens = 0
    for (const sample of this.window) tokens += sample.tokens
    return tokens
  }

  /**
   * Render the immutable view consumers read.
   * @param now - epoch milliseconds used for the rate window.
   * @param options - price table, currency, and per-route row cap.
   * @returns the accounting view.
   */
  snapshot(now: number, options: SnapshotOptions): AccountingView {
    const byModel = [...this.routes.values()]
      .map(route => ({ provider: route.provider, model: route.model, totals: route.totals }))
      .sort((left, right) => right.totals.totalTokens - left.totals.totalTokens
        || left.model.localeCompare(right.model))
      .slice(0, options.byModelLimit)
    const cost = estimateCost(byModel, options.prices, options.currency)
    return {
      requests: this.requestCount,
      since: this.since,
      ...this.lastActivityAt === undefined ? {} : { lastActivityAt: this.lastActivityAt },
      totals: this.totals,
      byModel,
      tokensPerMinute: this.rate(now),
      ...cost === undefined ? {} : { cost },
    }
  }

  /** The persistable projection of this counter. */
  toPersisted(): PersistedLedger {
    return {
      version: 1,
      since: this.since,
      ...this.lastActivityAt === undefined ? {} : { lastActivityAt: this.lastActivityAt },
      totals: this.totals,
      byModel: [...this.routes.values()].map(route => ({
        provider: route.provider,
        model: route.model,
        totals: route.totals,
      })),
    }
  }

  /**
   * Restore a counter from persisted JSON.
   *
   * A foreign, truncated, or older file is ignored rather than fatal: the
   * plugin must start counting even when its own cache is unusable.
   * @param value - parsed JSON, however malformed.
   * @param fallbackSince - epoch milliseconds used when the file omits a start.
   * @returns the restored counter, or undefined when nothing could be restored.
   */
  static restore(value: unknown, fallbackSince: number): MeterLedger | undefined {
    if (typeof value !== 'object' || value === null) return undefined
    const record = value as Record<string, unknown>
    const totals = readTotals(record['totals'])
    if (totals === undefined) return undefined
    const ledger = new MeterLedger(isCount(record['since']) ? record['since'] : fallbackSince)
    ledger.totals = totals
    ledger.requestCount = totals.requests
    const lastActivityAt = record['lastActivityAt']
    if (isCount(lastActivityAt)) ledger.lastActivityAt = lastActivityAt
    const byModel = record['byModel']
    if (Array.isArray(byModel)) {
      for (const entry of byModel) {
        if (typeof entry !== 'object' || entry === null) continue
        const candidate = entry as Record<string, unknown>
        const routeTotals = readTotals(candidate['totals'])
        const provider = candidate['provider']
        const model = candidate['model']
        if (routeTotals === undefined || typeof provider !== 'string' || typeof model !== 'string') continue
        ledger.routes.set(`${provider}\u0000${model}`, { provider, model, totals: routeTotals })
      }
    }
    return ledger
  }
}

/** Read one totals record from persisted JSON, or undefined when malformed. */
function readTotals(value: unknown): TokenTotals | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  const buckets: number[] = []
  for (const key of [
    'requests', 'inputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'outputTokens',
    'reasoningTokens', 'totalTokens',
  ]) {
    const field = record[key]
    if (!isCount(field)) return undefined
    buckets.push(field)
  }
  const [requests, inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, reasoningTokens, totalTokens] = buckets
  if (requests === undefined || inputTokens === undefined || cacheReadTokens === undefined
    || cacheWriteTokens === undefined || outputTokens === undefined
    || reasoningTokens === undefined || totalTokens === undefined) return undefined
  return {
    requests, inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, reasoningTokens, totalTokens,
  }
}
