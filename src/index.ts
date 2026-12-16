/**
 * dsh-api-meter host half.
 *
 * The plugin watches the durable session feed for billed model attempts, keeps
 * a rolling token counter (persisted next to the harness home), polls the
 * provider's account-balance endpoint through the harness credential seam, and
 * publishes both on one exact HTTP route the browser half polls.
 *
 * Three optional surfaces ride `ctx.inject`, so the plugin loads in any
 * composition that has the session feed and simply offers less where a service
 * is absent: `connection` (the authenticated status route), `credentials`
 * (balance reads), `tools` and `commands` (model- and human-facing reports).
 *
 * @module dsh-api-meter
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-commands'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-session'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'
import type { JsonSchemaNode, ToolDefinition } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-tools'
import { attemptOf } from './accounting.ts'
import { fetchBalance } from './balance.ts'
import { Config, resolveConfig } from './config.ts'
import type { Config as ApiMeterConfig } from './config.ts'
import { LedgerStore } from './ledger-store.ts'
import { formatMeterLine, formatMeterReport } from './report.ts'
import { DEFAULT_STATUS_ROUTE, type BalanceView, type MeterStatus } from './shared.ts'

export { Config }
export type { ApiMeterConfig }
export { DEFAULT_STATUS_ROUTE } from './shared.ts'

/** Cordis function-plugin name. */
export const name = 'api-meter'

/**
 * The shared-channel seat consumed here, typed locally on purpose: the
 * connection package is a browser-side package and this plugin needs exactly
 * one method of it. Reading an undeclared service throws in Cordis, so this is
 * only ever called from inside an `ctx.inject(['connection'], …)` child.
 */
interface ConnectionFetchRegistry {
  readonly fetch: {
    register(route: {
      readonly path: string
      readonly methods: readonly ('GET' | 'POST')[]
      readonly requestBody: 'buffered'
      readonly fetch: (request: Request) => Promise<Response>
    }): () => Promise<void>
  }
}

/** The composition's connection service; valid only where `inject` declared it. */
function connectionOf(ctx: Context): ConnectionFetchRegistry {
  return Reflect.get(ctx, 'connection') as ConnectionFetchRegistry
}

/** Wait between two low-balance warnings for the same figure. */
const LOW_BALANCE_COOLDOWN_MS = 30 * 60_000

/** Largest status body served; the payload's shape is small and fixed. */
const MAX_STATUS_BYTES = 64 * 1024

/** The `api_meter` tool's argument schema. */
const TOOL_PARAMETERS: Record<string, unknown> = {
  type: 'object',
  properties: {
    refresh: {
      type: 'boolean',
      description: 'Read the provider balance again before reporting.',
    },
  },
  required: [],
  additionalProperties: false,
}

/** The `api_meter` tool's canonical output schema. */
const TOOL_OUTPUT: JsonSchemaNode = {
  type: 'object',
  properties: { text: { type: 'string', description: 'Rendered usage and balance report.' } },
  required: ['text'],
  additionalProperties: false,
}

/** Balance state plus the read loop behind it. */
class BalanceMonitor {
  private view: BalanceView = { state: 'pending' }
  private inFlight: Promise<void> | undefined
  private timer: ReturnType<typeof setInterval> | undefined
  private warnedAt: number | undefined
  private warnedAmount: number | undefined

  /**
   * @param readKey - resolves the provider credential, or undefined while unconfigured.
   * @param options - polling cadence, endpoint, and warning threshold.
   */
  constructor(
    private readonly readKey: () => Promise<string | undefined>,
    private readonly options: {
      readonly baseURL: string
      readonly balancePath: string
      readonly pollMs: number
      readonly timeoutMs: number
      readonly lowBalanceThreshold: number
      readonly signal: AbortSignal
      readonly warn: (message: string) => void
    },
  ) {}

  /** The latest read's outcome. */
  snapshot(): BalanceView {
    return this.view
  }

  /** Start polling: one immediate read, then the configured cadence. */
  start(): void {
    if (this.timer !== undefined) return
    void this.refresh()
    this.timer = setInterval(() => { void this.refresh() }, this.options.pollMs)
  }

  /** Stop polling. */
  stop(): void {
    if (this.timer === undefined) return
    clearInterval(this.timer)
    this.timer = undefined
  }

  /** Run one read, joining a read already in flight. */
  refresh(): Promise<void> {
    this.inFlight ??= this.run().finally(() => { this.inFlight = undefined })
    return this.inFlight
  }

  private async run(): Promise<void> {
    if (this.options.signal.aborted) return
    const apiKey = await this.readKey()
    if (apiKey === undefined) {
      this.view = { state: 'unconfigured', message: 'the provider credential is not configured' }
      return
    }
    const view = await fetchBalance({
      baseURL: this.options.baseURL,
      path: this.options.balancePath,
      apiKey,
      timeoutMs: this.options.timeoutMs,
      signal: this.options.signal,
    })
    this.view = view
    if (view.state === 'ok') this.checkLowBalance(view)
  }

  /** Warn once per cooldown while the reported total sits below the threshold. */
  private checkLowBalance(view: Extract<BalanceView, { state: 'ok' }>): void {
    const threshold = this.options.lowBalanceThreshold
    if (threshold <= 0) return
    for (const line of view.lines) {
      const amount = Number.parseFloat(line.total)
      if (!Number.isFinite(amount) || amount >= threshold) continue
      const now = Date.now()
      if (this.warnedAmount === amount
        && this.warnedAt !== undefined
        && now - this.warnedAt < LOW_BALANCE_COOLDOWN_MS) return
      this.warnedAt = now
      this.warnedAmount = amount
      this.options.warn(
        `balance is low: ${line.total} ${line.currency} (threshold ${String(threshold)})`,
      )
      return
    }
  }
}

/**
 * Mount the monitor.
 * @param ctx - the plugin's context.
 * @param config - optional configuration; every field has a default.
 */
export function apply(ctx: Context, config: ApiMeterConfig = {}): void {
  const resolved = resolveConfig(config)
  const warn = (message: string): void => { console.warn(`[api-meter] ${message}`) }
  const store = new LedgerStore(resolved.persistPath, resolved.persistDebounceMs, warn)
  const startedAt = Date.now()
  const ledger = store.load(startedAt)
  const lifetime = new AbortController()

  /** Resolver replaced by the `credentials` injection; absent service reads as unconfigured. */
  let readKey = async (): Promise<string | undefined> => undefined
  const monitor = new BalanceMonitor(() => readKey(), {
    baseURL: resolved.baseURL,
    balancePath: resolved.balancePath,
    pollMs: resolved.balancePollMs,
    timeoutMs: resolved.balanceTimeoutMs,
    lowBalanceThreshold: resolved.lowBalanceThreshold,
    signal: lifetime.signal,
    warn,
  })

  /** The current status payload; every surface renders this exact object graph. */
  const status = (): MeterStatus => ({
    generatedAt: Date.now(),
    route: DEFAULT_STATUS_ROUTE,
    accounting: ledger.snapshot(Date.now(), {
      prices: resolved.prices,
      currency: resolved.currency,
      byModelLimit: resolved.byModelLimit,
    }),
    balance: monitor.snapshot(),
  })

  // Billed attempts arrive on the durable session feed. The observer is
  // contained by the session service, so a malformed event cannot fail a turn.
  ctx.on('session/event', (_session, event: SessionEvent) => {
    const attempt = attemptOf(event, Date.now())
    if (attempt === undefined) return
    ledger.record(attempt)
    store.schedule(ledger.toPersisted())
  })

  // The counter file starts existing with the process, so a crash before the
  // first attempt still records when counting began.
  store.schedule(ledger.toPersisted())

  ctx.inject(['credentials'], (child) => {
    child.effect(() => {
      readKey = async () =>
        (await child.credentials.resolve(credentialRef(resolved.apiKeyEnv)))?.value
      monitor.start()
      return () => {
        readKey = async () => undefined
        monitor.stop()
      }
    }, 'api-meter: balance polling')
  })

  // The status route is an exact Fetch route on the shared `/api` channel: the
  // composition's connection carrier applies its Host/Origin fence and its
  // browser-session authentication before this handler runs, and answers 401 by
  // itself when the caller has no session. Compositions without that service
  // simply expose no HTTP surface.
  ctx.inject(['connection'], (child) => {
    child.effect(() => connectionOf(child).fetch.register({
      path: DEFAULT_STATUS_ROUTE,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          if (request.method === 'POST') await monitor.refresh()
          else if (monitor.snapshot().state === 'pending') void monitor.refresh()
          const body = JSON.stringify(status())
          if (body.length > MAX_STATUS_BYTES) {
            return new Response('status payload exceeds the accepted bound', { status: 500 })
          }
          return new Response(body, {
            status: 200,
            headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
          })
        } catch (error) {
          // A thrown handler would reach the carrier as an opaque failure; the
          // panel can only help if the reason travels with the response.
          const reason = error instanceof Error ? error.message : String(error)
          console.warn(`[api-meter] status request failed: ${reason}`)
          return new Response(`api-meter status failed: ${reason}`, { status: 500 })
        }
      },
    }), `api-meter: ${DEFAULT_STATUS_ROUTE}`)
  })

  ctx.inject(['tools'], (child) => {
    const tool: ToolDefinition = {
      name: 'api_meter',
      description:
        'Report local API token traffic and the provider account balance. '
        + 'Read-only; the numbers come from this machine\'s own accounting and the provider balance endpoint.',
      parameters: TOOL_PARAMETERS,
      output: {
        schema: TOOL_OUTPUT,
        render: (_args, value) => [
          { type: 'text', text: String((value as { readonly text?: unknown }).text ?? '') },
        ],
      },
      execute: async (args) => {
        const options = args as { refresh?: boolean }
        if (options.refresh === true) await monitor.refresh()
        return { text: formatMeterReport(status(), resolved.reportLocale) }
      },
    }
    child.effect(() => child.tools.register(tool), 'api-meter: api_meter tool')
  })

  ctx.inject(['commands'], (child) => {
    child.effect(() => child.commands.register({
      name: 'usage',
      description: 'Show local API token traffic and the provider account balance.',
      handler: () => ({ kind: 'success', text: formatMeterReport(status(), resolved.reportLocale) }),
    }), 'api-meter: /usage command')
  })

  if (resolved.logIntervalMs > 0) {
    ctx.effect(() => {
      const timer = setInterval(() => { console.log(formatMeterLine(status())) }, resolved.logIntervalMs)
      return () => { clearInterval(timer) }
    }, 'api-meter: periodic status')
  }

  ctx.effect(() => () => {
    lifetime.abort()
    store.flush(ledger.toPersisted())
  }, 'api-meter: teardown')

  console.log(
    `[api-meter] monitoring: route=${DEFAULT_STATUS_ROUTE} counters=${resolved.persistPath}`
    + ` credential=${resolved.apiKeyEnv} balance=${resolved.baseURL}${resolved.balancePath}`,
  )
}
