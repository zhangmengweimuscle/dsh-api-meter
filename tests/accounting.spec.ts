// Token accounting is a pure fold: these specs pin the bucket arithmetic, the
// attempt extraction, the rolling window, and the persistence round-trip.
import { describe, expect, it } from 'vitest'
import type { TokenUsage } from '@deepseek-ai/dsh-llm/types'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'
import {
  MeterLedger, UNATTRIBUTED_MODEL, addTotals, attemptOf, emptyTotals, estimateCost, totalsOf,
} from '../src/accounting.ts'
import type { PriceRule } from '../src/shared.ts'

/** Minimal durable-event envelope; only the members under test are meaningful. */
function event(seq: number, type: string, data: unknown): SessionEvent {
  return { seq, time: seq, type, data } as unknown as SessionEvent
}

/** A complete provider usage report. */
function usage(overrides: Partial<TokenUsage> = {}): TokenUsage {
  return { inputTokens: 100, outputTokens: 20, ...overrides }
}

/** One settled attempt as the log records it. */
function messageEvent(
  seq: number,
  reported: TokenUsage | undefined,
  options: {
    provider?: string
    model?: string
    streamUsage?: TokenUsage
  } = {},
): SessionEvent {
  const provider = options.provider ?? 'deepseek'
  const model = options.model ?? 'deepseek-flash'
  const stream = [
    { type: 'chunk', time: seq, chunk: { type: 'block-start', index: 0, blockType: 'text' } },
    ...options.streamUsage === undefined
      ? []
      : [{ type: 'chunk', time: seq + 1, chunk: { type: 'usage', usage: options.streamUsage } }],
  ]
  return event(seq, 'assistant/message', {
    turn: 1,
    step: 1,
    ...reported === undefined ? {} : { usage: reported },
    stream,
    message: {
      id: `message-${String(seq)}`,
      role: 'assistant',
      content: [{ type: 'text', text: 'done' }],
      source: { kind: 'model', provider, model },
    },
  })
}

/** One attempt that committed no surface message but reported usage. */
function attemptEvent(seq: number, streamUsage: TokenUsage): SessionEvent {
  return event(seq, 'assistant/attempt', {
    turn: 1,
    step: 1,
    stream: [{ type: 'chunk', time: seq, chunk: { type: 'usage', usage: streamUsage } }],
  })
}

describe('totalsOf', () => {
  it('reports disjoint buckets and sums them when the provider states no total', () => {
    expect(totalsOf(usage())).toEqual({
      requests: 1,
      inputTokens: 100,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 20,
      reasoningTokens: 0,
      totalTokens: 120,
    })
  })

  it('counts cache buckets and reasoning when reported', () => {
    expect(totalsOf(usage({ cacheReadTokens: 900, cacheWriteTokens: 5, reasoningTokens: 7 })))
      .toMatchObject({ cacheReadTokens: 900, cacheWriteTokens: 5, reasoningTokens: 7, totalTokens: 1_025 })
  })

  it('prefers an exact provider total and rejects a contradictory one', () => {
    expect(totalsOf(usage({ totalTokens: 1_000 }))?.totalTokens).toBe(1_000)
    // A total below the reported buckets cannot be the authoritative figure.
    expect(totalsOf(usage({ totalTokens: 3 }))?.totalTokens).toBe(120)
    expect(totalsOf(usage({ totalTokens: 2.5 }))?.totalTokens).toBe(120)
  })

  it('refuses counts a provider could not have reported', () => {
    expect(totalsOf(usage({ inputTokens: -1 }))).toBeUndefined()
    expect(totalsOf(usage({ outputTokens: 1.5 }))).toBeUndefined()
    expect(totalsOf(usage({ cacheReadTokens: Number.NaN }))).toBeUndefined()
    expect(totalsOf(usage({ reasoningTokens: -2 }))).toBeUndefined()
  })
})

describe('addTotals', () => {
  it('adds every bucket without mutating either side', () => {
    const left = emptyTotals()
    const right = totalsOf(usage({ cacheReadTokens: 3, cacheWriteTokens: 4, reasoningTokens: 5 }))
    expect(right).toBeDefined()
    const sum = addTotals(left, right!)
    expect(sum).toEqual(right)
    expect(left.totalTokens).toBe(0)
  })
})

describe('attemptOf', () => {
  it('attributes a settled message to its provider route', () => {
    const record = attemptOf(messageEvent(3, usage()), 1_000)
    expect(record).toEqual({ at: 1_000, provider: 'deepseek', model: 'deepseek-flash', usage: usage() })
  })

  it('falls back to the embedded stream usage', () => {
    const record = attemptOf(messageEvent(3, undefined, { streamUsage: usage({ outputTokens: 5 }) }), 7)
    expect(record?.usage.outputTokens).toBe(5)
  })

  it('counts an attempt that produced no surface message as unattributed', () => {
    const record = attemptOf(attemptEvent(4, usage()), 9)
    expect(record).toEqual({ at: 9, provider: '', model: UNATTRIBUTED_MODEL, usage: usage() })
  })

  it('ignores events that bill nothing', () => {
    expect(attemptOf(messageEvent(3, undefined), 1)).toBeUndefined()
    expect(attemptOf(event(1, 'turn/start', { turn: 1 }), 1)).toBeUndefined()
  })
})

describe('MeterLedger', () => {
  const options = { prices: [] as readonly PriceRule[], currency: 'CNY', byModelLimit: 8 }

  it('accumulates totals, routes, and the request count', () => {
    const ledger = new MeterLedger(0)
    ledger.record({ at: 1_000, provider: 'deepseek', model: 'deepseek-flash', usage: usage() })
    ledger.record({
      at: 2_000, provider: 'deepseek', model: 'deepseek-flash', usage: usage({ inputTokens: 1 }),
    })
    ledger.record({ at: 3_000, provider: 'openai', model: 'gpt-5', usage: usage({ outputTokens: 7 }) })
    const view = ledger.snapshot(3_000, options)
    expect(view.requests).toBe(3)
    expect(view.totals.inputTokens).toBe(201)
    expect(view.totals.outputTokens).toBe(47)
    expect(view.lastActivityAt).toBe(3_000)
    expect(view.byModel).toEqual([
      { provider: 'deepseek', model: 'deepseek-flash', totals: expect.objectContaining({ requests: 2 }) as never },
      { provider: 'openai', model: 'gpt-5', totals: expect.objectContaining({ requests: 1 }) as never },
    ])
  })

  it('measures the burn rate over the trailing minute only', () => {
    const ledger = new MeterLedger(0)
    // 100 tokens each: the first sample falls outside the window at t=90s.
    ledger.record({ at: 0, provider: 'p', model: 'm', usage: usage({ outputTokens: 0 }) })
    ledger.record({ at: 90_000, provider: 'p', model: 'm', usage: usage({ outputTokens: 0 }) })
    expect(ledger.snapshot(90_000, options).tokensPerMinute).toBe(100)
    ledger.record({ at: 95_000, provider: 'p', model: 'm', usage: usage({ outputTokens: 0 }) })
    expect(ledger.snapshot(95_000, options).tokensPerMinute).toBe(200)
    expect(ledger.snapshot(200_000, options).tokensPerMinute).toBe(0)
  })

  it('caps the per-route rows it reports', () => {
    const ledger = new MeterLedger(0)
    for (let index = 0; index < 4; index += 1) {
      ledger.record({
        at: index, provider: 'p', model: `m${String(index)}`, usage: usage({ outputTokens: index }),
      })
    }
    expect(ledger.snapshot(10, { ...options, byModelLimit: 2 }).byModel).toHaveLength(2)
  })

  it('ignores usage it cannot account', () => {
    const ledger = new MeterLedger(0)
    ledger.record({ at: 1, provider: 'p', model: 'm', usage: usage({ inputTokens: -1 }) })
    expect(ledger.snapshot(1, options).requests).toBe(0)
  })

  it('round-trips through its persisted projection', () => {
    const ledger = new MeterLedger(500)
    ledger.record({ at: 900, provider: 'deepseek', model: 'deepseek-flash', usage: usage({ cacheReadTokens: 9 }) })
    const restored = MeterLedger.restore(JSON.parse(JSON.stringify(ledger.toPersisted())), 0)
    expect(restored).toBeDefined()
    const view = restored!.snapshot(1_000, options)
    expect(view.since).toBe(500)
    expect(view.requests).toBe(1)
    expect(view.totals.cacheReadTokens).toBe(9)
    expect(view.lastActivityAt).toBe(900)
    expect(view.byModel).toEqual([
      { provider: 'deepseek', model: 'deepseek-flash', totals: expect.objectContaining({ requests: 1 }) as never },
    ])
  })

  it('refuses a persisted counter it cannot trust', () => {
    expect(MeterLedger.restore(undefined, 0)).toBeUndefined()
    expect(MeterLedger.restore({ version: 1 }, 0)).toBeUndefined()
    expect(MeterLedger.restore({ totals: { requests: -1 } }, 0)).toBeUndefined()
    // A usable totals record restores even when the route list is garbage.
    const restored = MeterLedger.restore({
      totals: emptyTotals(),
      byModel: [null, { provider: 1, model: 'x', totals: emptyTotals() }, { provider: 'p', model: 'm' }],
      lastActivityAt: 'later',
    }, 42)
    expect(restored?.snapshot(1, { prices: [], currency: 'CNY', byModelLimit: 8 }).byModel).toEqual([])
    expect(restored?.snapshot(1, { prices: [], currency: 'CNY', byModelLimit: 8 }).since).toBe(42)
  })
})

describe('estimateCost', () => {
  const rules: readonly PriceRule[] = [{ model: 'deepseek-flash', input: 2, cacheRead: 0.5, output: 8 }]

  it('stays absent while no price rule is configured', () => {
    expect(estimateCost([], [], 'CNY')).toBeUndefined()
  })

  it('prices matched routes and names the unmatched ones', () => {
    const estimate = estimateCost([
      {
        provider: 'deepseek',
        model: 'deepseek-flash',
        totals: { ...emptyTotals(), inputTokens: 1_000_000, cacheReadTokens: 1_000_000, outputTokens: 1_000_000 },
      },
      { provider: 'openai', model: 'gpt-5', totals: { ...emptyTotals(), outputTokens: 10, totalTokens: 10 } },
    ], rules, 'CNY')
    expect(estimate?.amount).toBeCloseTo(10.5)
    expect(estimate?.unpricedModels).toEqual(['gpt-5'])
    expect(estimate?.currency).toBe('CNY')
  })

  it('does not report a model whose tokens are all zero', () => {
    const estimate = estimateCost(
      [{ provider: 'p', model: 'unknown', totals: emptyTotals() }],
      rules,
      'CNY',
    )
    expect(estimate?.amount).toBe(0)
    expect(estimate?.unpricedModels).toEqual([])
  })
})
