// Config resolution re-judges every default and bound a programmatic
// composition can bypass, so it must fail loud and name the field.
import { describe, expect, it } from 'vitest'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { Config, DEFAULT_API_KEY_ENV, DEFAULT_BALANCE_PATH, DEFAULT_BASE_URL, resolveConfig } from '../src/config.ts'

describe('resolveConfig defaults', () => {
  it('resolves an empty config to usable facts', () => {
    const resolved = resolveConfig()
    expect(resolved.apiKeyEnv).toBe(DEFAULT_API_KEY_ENV)
    expect(resolved.baseURL).toBe(DEFAULT_BASE_URL)
    expect(resolved.balancePath).toBe(DEFAULT_BALANCE_PATH)
    expect(resolved.balancePollMs).toBe(60_000)
    expect(resolved.balanceTimeoutMs).toBe(10_000)
    expect(resolved.persistPath).toBe(dshHomePath('api-meter', 'usage.json'))
    expect(resolved.persistDebounceMs).toBe(2_000)
    expect(resolved.reportLocale).toBe('zh')
    expect(resolved.lowBalanceThreshold).toBe(0)
    expect(resolved.logIntervalMs).toBe(0)
    expect(resolved.currency).toBe('CNY')
    expect(resolved.byModelLimit).toBe(8)
    expect(resolved.prices).toEqual([])
  })

  it('fills a price rule\'s missing cache rate', () => {
    const resolved = resolveConfig({
      prices: [{ model: 'deepseek-flash', input: 2, output: 8 }],
    })
    expect(resolved.prices).toEqual([{ model: 'deepseek-flash', input: 2, cacheRead: 0, output: 8 }])
  })

  it('exports the schema the Loader validates against, filling defaults', () => {
    const validated = Config['~standard'].validate({
      baseURL: 'https://gw.example.com/v1',
      prices: [{ model: 'm', input: 1, output: 1 }],
    }) as { value: { baseURL: string, prices: readonly unknown[], balancePollMs: number } }
    expect(validated.value.baseURL).toBe('https://gw.example.com/v1')
    expect(validated.value.prices).toHaveLength(1)
    expect(validated.value.balancePollMs).toBe(60_000)
  })
})

describe('resolveConfig refusals', () => {
  const cases: readonly { name: string; config: Parameters<typeof resolveConfig>[0]; message: RegExp }[] = [
    { name: 'non-POSIX credential ref', config: { apiKeyEnv: 'not a name' }, message: /apiKeyEnv/ },
    { name: 'relative base URL', config: { baseURL: 'api.deepseek.com' }, message: /not an absolute URL/ },
    { name: 'non-HTTP scheme', config: { baseURL: 'ftp://api.deepseek.com' }, message: /http or https/ },
    { name: 'relative balance path', config: { balancePath: 'user/balance' }, message: /balancePath/ },
    { name: 'balance path with a query', config: { balancePath: '/user/balance?x=1' }, message: /balancePath/ },
    { name: 'empty counter path', config: { persistPath: '   ' }, message: /persistPath/ },
    { name: 'unknown report locale', config: { reportLocale: 'fr' as 'zh' }, message: /reportLocale/ },
    { name: 'negative low-balance threshold', config: { lowBalanceThreshold: -1 }, message: /lowBalanceThreshold/ },
    { name: 'empty currency', config: { currency: '' }, message: /currency/ },
    { name: 'empty price model', config: { prices: [{ model: ' ', input: 1, output: 1 }] }, message: /model id/ },
    { name: 'negative price', config: { prices: [{ model: 'm', input: -1, output: 1 }] }, message: /negative/ },
    { name: 'poll interval below the floor', config: { balancePollMs: 10 }, message: /balancePollMs/ },
    { name: 'timeout above the ceiling', config: { balanceTimeoutMs: 600_000 }, message: /balanceTimeoutMs/ },
    { name: 'debounce above the ceiling', config: { persistDebounceMs: 600_000 }, message: /persistDebounceMs/ },
    { name: 'log interval not an integer', config: { logIntervalMs: 1.5 }, message: /logIntervalMs/ },
    { name: 'row cap above the ceiling', config: { byModelLimit: 0 }, message: /byModelLimit/ },
  ]

  for (const { name, config, message } of cases) {
    it(`refuses ${name}`, () => {
      expect(() => resolveConfig(config)).toThrow(message)
    })
  }
})
