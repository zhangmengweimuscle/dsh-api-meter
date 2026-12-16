// Report text is the human- and model-facing surface: these specs pin the
// compact figures and every branch of the rendered sections.
import { describe, expect, it } from 'vitest'
import { emptyTotals } from '../src/accounting.ts'
import { formatCount, formatMeterLine, formatMeterReport, formatTokens } from '../src/report.ts'
import type { MeterStatus } from '../src/shared.ts'

/** One status payload with only the members under test varied. */
function status(overrides: Partial<MeterStatus> = {}): MeterStatus {
  return {
    generatedAt: 1_000,
    route: '/api-meter/status',
    accounting: {
      requests: 2,
      since: 0,
      lastActivityAt: 500,
      totals: {
        requests: 2,
        inputTokens: 1_000,
        cacheReadTokens: 2_000,
        cacheWriteTokens: 0,
        outputTokens: 500,
        reasoningTokens: 25,
        totalTokens: 3_500,
      },
      byModel: [
        {
          provider: 'deepseek',
          model: 'deepseek-flash',
          totals: {
            requests: 2,
            inputTokens: 1_000,
            cacheReadTokens: 2_000,
            cacheWriteTokens: 0,
            outputTokens: 500,
            reasoningTokens: 25,
            totalTokens: 3_500,
          },
        },
      ],
      tokensPerMinute: 1_500,
    },
    balance: { state: 'ok', isAvailable: true, lines: [{ currency: 'CNY', total: '110.00', granted: '10.00', toppedUp: '100.00' }], fetchedAt: 0 },
    ...overrides,
  }
}

describe('formatTokens', () => {
  it('compacts by magnitude', () => {
    expect(formatTokens(847)).toBe('847')
    expect(formatTokens(1_500)).toBe('1.5k')
    expect(formatTokens(12_345)).toBe('12.3k')
    expect(formatTokens(1_500_000)).toBe('1.50M')
    expect(formatTokens(2_000_000_000)).toBe('2.00B')
  })

  it('renders a non-finite figure as unknown', () => {
    expect(formatTokens(Number.NaN)).toBe('—')
  })
})

describe('formatCount', () => {
  it('groups and rounds', () => {
    expect(formatCount(1_234_567)).toBe('1,234,567')
    expect(formatCount(12.4)).toBe('12')
    expect(formatCount(Number.POSITIVE_INFINITY)).toBe('—')
  })
})

describe('formatMeterReport', () => {
  it('renders the traffic, route, and balance sections in Chinese', () => {
    const text = formatMeterReport(status(), 'zh')
    expect(text).toContain('DSH API 用量')
    expect(text).toContain('请求数')
    expect(text).toContain('3,500')
    expect(text).toContain('1.5k tok/min')
    expect(text).toContain('deepseek-flash (deepseek)')
    expect(text).toContain('CNY: 总额 110.00 (赠送 10.00 / 充值 100.00)')
  })

  it('renders the English vocabulary', () => {
    const text = formatMeterReport(status(), 'en')
    expect(text).toContain('DSH API usage')
    expect(text).toContain('Cache read')
    expect(text).toContain('Account balance')
  })

  it('states the estimated cost and names unpriced models', () => {
    const text = formatMeterReport(status({
      accounting: {
        ...status().accounting,
        cost: { currency: 'CNY', amount: 12.3456, unpricedModels: ['gpt-5'] },
      },
    }), 'en')
    expect(text).toContain('Estimated cost')
    expect(text).toContain('12.3456 CNY')
    expect(text).toContain('Unpriced models')
    expect(text).toContain('gpt-5')
  })

  it('reports an empty accounting state', () => {
    const text = formatMeterReport(status({
      accounting: {
        requests: 0,
        since: 0,
        totals: emptyTotals(),
        byModel: [],
        tokensPerMinute: 0,
      },
    }), 'en')
    expect(text).toContain('By model')
    expect(text).toContain('(none)')
    expect(text).not.toContain('Last activity')
  })

  it('renders each balance state that is not a read result', () => {
    expect(formatMeterReport(status({ balance: { state: 'pending' } }), 'en')).toContain('not read yet')
    expect(formatMeterReport(status({ balance: { state: 'unconfigured', message: 'DEEPSEEK_API_KEY' } }), 'en'))
      .toContain('credential unconfigured: DEEPSEEK_API_KEY')
    expect(formatMeterReport(status({ balance: { state: 'error', message: 'HTTP 401' } }), 'en'))
      .toContain('HTTP 401')
  })

  it('flags an unavailable account', () => {
    const text = formatMeterReport(status({
      balance: {
        state: 'ok',
        isAvailable: false,
        lines: [{ currency: 'CNY', total: '0.00', granted: '0.00', toppedUp: '0.00' }],
        fetchedAt: 0,
      },
    }), 'en')
    expect(text).toContain('account unavailable')
  })
})

describe('formatMeterLine', () => {
  it('renders one line for each balance state', () => {
    expect(formatMeterLine(status())).toBe('[api-meter] requests=2 tokens=3.5k rate=1.5k/min balance=CNY 110.00')
    expect(formatMeterLine(status({ balance: { state: 'pending' } })))
      .toBe('[api-meter] requests=2 tokens=3.5k rate=1.5k/min balance=pending')
    expect(formatMeterLine(status({ balance: { state: 'error', message: 'down' } })))
      .toBe('[api-meter] requests=2 tokens=3.5k rate=1.5k/min balance=error')
    expect(formatMeterLine(status({
      balance: { state: 'ok', isAvailable: true, lines: [], fetchedAt: 0 },
    }))).toBe('[api-meter] requests=2 tokens=3.5k rate=1.5k/min balance=n/a')
  })
})
