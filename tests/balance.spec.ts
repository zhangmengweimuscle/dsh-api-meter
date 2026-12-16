// The balance client is defined by its refusals: one documented request shape,
// a defensive decode, and every failure as a value.
import { describe, expect, it } from 'vitest'
import { balanceUrl, decodeBalance, fetchBalance } from '../src/balance.ts'

/** A fetch stub answering one canned response. */
function stubFetch(
  answer: () => Promise<Response> | Response,
): typeof globalThis.fetch {
  return (async () => await answer()) as unknown as typeof globalThis.fetch
}

describe('balanceUrl', () => {
  it('joins the endpoint onto the root', () => {
    expect(balanceUrl('https://api.deepseek.com', '/user/balance'))
      .toBe('https://api.deepseek.com/user/balance')
  })

  it('keeps a deployment path prefix and a missing separator', () => {
    expect(balanceUrl('https://gw.example.com/proxy/', '/user/balance'))
      .toBe('https://gw.example.com/proxy/user/balance')
    expect(balanceUrl('https://api.deepseek.com', 'user/balance'))
      .toBe('https://api.deepseek.com/user/balance')
  })
})

describe('decodeBalance', () => {
  it('decodes the documented payload', () => {
    expect(decodeBalance({
      is_available: true,
      balance_infos: [{
        currency: 'CNY',
        total_balance: '110.00',
        granted_balance: '10.00',
        topped_up_balance: '100.00',
      }],
    })).toEqual({
      ok: true,
      isAvailable: true,
      lines: [{ currency: 'CNY', total: '110.00', granted: '10.00', toppedUp: '100.00' }],
    })
  })

  it('accepts numeric amounts and a missing availability flag', () => {
    const decoded = decodeBalance({ balance_infos: [{ total_balance: 3, currency: 'USD' }] })
    expect(decoded).toEqual({
      ok: true,
      isAvailable: true,
      lines: [{ currency: 'USD', total: '3', granted: '0', toppedUp: '0' }],
    })
  })

  it('reports an unavailable account', () => {
    const decoded = decodeBalance({ is_available: false, balance_infos: [{ total_balance: '0' }] })
    expect(decoded).toMatchObject({ ok: true, isAvailable: false, lines: [{ currency: '?' }] })
  })

  it('refuses payloads it cannot read', () => {
    expect(decodeBalance(null)).toEqual({ ok: false, message: 'balance response is not a JSON object' })
    expect(decodeBalance([])).toEqual({ ok: false, message: 'balance response is not a JSON object' })
    expect(decodeBalance({})).toEqual({ ok: false, message: 'balance response carries no balance_infos' })
    expect(decodeBalance({ balance_infos: [] }))
      .toEqual({ ok: false, message: 'balance response carries no balance_infos' })
    expect(decodeBalance({ balance_infos: ['x'] }))
      .toEqual({ ok: false, message: 'balance_infos entry is not an object' })
    expect(decodeBalance({ balance_infos: [{}] }))
      .toEqual({ ok: false, message: 'balance_infos entry has no total_balance' })
    expect(decodeBalance({ balance_infos: [{ total_balance: null }] }))
      .toEqual({ ok: false, message: 'balance_infos entry has no total_balance' })
  })
})

describe('fetchBalance', () => {
  const query = {
    baseURL: 'https://api.deepseek.com',
    path: '/user/balance',
    apiKey: 'secret',
    timeoutMs: 1_000,
  }

  it('returns the decoded lines and sends the bearer credential', async () => {
    const seen: { url?: string; authorization?: string } = {}
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      seen.url = String(url)
      seen.authorization = (init?.headers as Record<string, string>)['authorization'] ?? ''
      return new Response(JSON.stringify({
        is_available: true,
        balance_infos: [{ currency: 'CNY', total_balance: '7.50' }],
      }), { status: 200 })
    }) as unknown as typeof globalThis.fetch
    const view = await fetchBalance({ ...query, fetchImpl })
    expect(seen.url).toBe('https://api.deepseek.com/user/balance')
    expect(seen.authorization).toBe('Bearer secret')
    expect(view).toMatchObject({ state: 'ok', isAvailable: true, lines: [{ total: '7.50' }] })
  })

  it('reports an HTTP failure with the provider body', async () => {
    const view = await fetchBalance({
      ...query,
      fetchImpl: stubFetch(() => new Response('insufficient permission', { status: 401 })),
    })
    expect(view).toMatchObject({
      state: 'error',
      message: 'provider returned HTTP 401: insufficient permission',
    })
  })

  it('omits an oversized failure body', async () => {
    const view = await fetchBalance({
      ...query,
      fetchImpl: stubFetch(() => new Response('x'.repeat(70_000), { status: 500 })),
    })
    expect(view).toMatchObject({ state: 'error', message: 'provider returned HTTP 500' })
  })

  it('reports a body that is not JSON', async () => {
    const view = await fetchBalance({ ...query, fetchImpl: stubFetch(() => new Response('<html>', { status: 200 })) })
    expect(view).toMatchObject({ state: 'error', message: 'balance response is not valid JSON' })
  })

  it('refuses a successful body larger than the accepted bound', async () => {
    const body = JSON.stringify({ balance_infos: [{ total_balance: 'x'.repeat(70_000) }] })
    const view = await fetchBalance({ ...query, fetchImpl: stubFetch(() => new Response(body, { status: 200 })) })
    expect(view).toMatchObject({ state: 'error', message: 'balance response is larger than the accepted bound' })
  })

  it('reports a transport failure instead of throwing', async () => {
    const view = await fetchBalance({
      ...query,
      fetchImpl: stubFetch(() => { throw new Error('connect ECONNREFUSED') }),
    })
    expect(view).toMatchObject({ state: 'error', message: 'connect ECONNREFUSED' })
  })

  it('normalizes an empty transport failure', async () => {
    const view = await fetchBalance({
      ...query,
      fetchImpl: (async () => { throw '' }) as unknown as typeof globalThis.fetch,
    })
    expect(view).toMatchObject({ state: 'error', message: 'balance request failed' })
  })

  it('gives up at its deadline', async () => {
    const fetchImpl = (async (_url: string | URL, init?: RequestInit) => await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => { reject(new Error('aborted')) })
    })) as unknown as typeof globalThis.fetch
    const view = await fetchBalance({ ...query, timeoutMs: 5, fetchImpl })
    expect(view).toMatchObject({ state: 'error' })
  })

  it('observes caller cancellation', async () => {
    const controller = new AbortController()
    const fetchImpl = (async (_url: string | URL, init?: RequestInit) => await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => { reject(new Error('aborted')) })
      controller.abort()
    })) as unknown as typeof globalThis.fetch
    const view = await fetchBalance({ ...query, signal: controller.signal, fetchImpl })
    expect(view).toMatchObject({ state: 'error' })
  })

  it('hands an already-aborted signal to the transport', async () => {
    const controller = new AbortController()
    controller.abort()
    let aborted = false
    const fetchImpl = (async (_url: string | URL, init?: RequestInit) => {
      aborted = init?.signal?.aborted === true
      return new Response('{}', { status: 200 })
    }) as unknown as typeof globalThis.fetch
    await fetchBalance({ ...query, signal: controller.signal, fetchImpl })
    expect(aborted).toBe(true)
  })
})
