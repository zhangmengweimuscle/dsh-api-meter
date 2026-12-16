// The polling feed is the browser half's only transport: these specs pin its
// snapshot identity, request methods, failure text, and timer lifetime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMeterFeed } from '../src/client/feed.ts'
import type { MeterStatus } from '../src/shared.ts'

const ROUTE = '/api/api-meter.status'
const PAYLOAD = { generatedAt: 1, route: ROUTE } as unknown as MeterStatus

/** A fetch stub that answers the nth call from a script and records methods. */
function scriptedFetch(answers: readonly (() => Response | Promise<Response>)[]): {
  fetchImpl: typeof globalThis.fetch
  calls: () => number
  methods: () => string[]
} {
  let calls = 0
  const methods: string[] = []
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    const answer = answers[Math.min(calls, answers.length - 1)]
    calls += 1
    methods.push(init?.method ?? 'GET')
    if (answer === undefined) throw new Error('unscripted call')
    return await answer()
  }) as unknown as typeof globalThis.fetch
  return { fetchImpl, calls: () => calls, methods: () => methods }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('createMeterFeed', () => {
  it('publishes the decoded payload and keeps the snapshot stable between reads', async () => {
    const { fetchImpl, methods } = scriptedFetch([() => new Response(JSON.stringify(PAYLOAD), { status: 200 })])
    const feed = createMeterFeed({ route: ROUTE, intervalMs: 1_000, fetchImpl })
    const seen: unknown[] = []
    feed.subscribe(() => { seen.push(feed.getSnapshot()) })
    await vi.advanceTimersByTimeAsync(0)
    const first = feed.getSnapshot()
    expect(first.payload).toEqual(PAYLOAD)
    expect(first.loading).toBe(false)
    expect(first.failure).toBeUndefined()
    expect(seen.length).toBeGreaterThan(0)
    expect(methods()).toEqual(['GET'])
    feed.stop()
  })

  it('reports an HTTP failure and keeps the last payload', async () => {
    const { fetchImpl } = scriptedFetch([
      () => new Response(JSON.stringify(PAYLOAD), { status: 200 }),
      () => new Response('nope', { status: 401 }),
    ])
    const feed = createMeterFeed({ route: ROUTE, intervalMs: 1_000, fetchImpl })
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(feed.getSnapshot().payload).toEqual(PAYLOAD)
    expect(feed.getSnapshot().failure).toBe('HTTP 401')
    feed.stop()
  })

  it('reports a transport failure', async () => {
    const { fetchImpl } = scriptedFetch([() => { throw new Error('offline') }])
    const feed = createMeterFeed({ route: ROUTE, intervalMs: 1_000, fetchImpl })
    await vi.advanceTimersByTimeAsync(0)
    expect(feed.getSnapshot().failure).toBe('offline')
    feed.stop()
  })

  it('shortens an oversized failure text', async () => {
    const { fetchImpl } = scriptedFetch([() => { throw new Error('x'.repeat(400)) }])
    const feed = createMeterFeed({ route: ROUTE, intervalMs: 1_000, fetchImpl })
    await vi.advanceTimersByTimeAsync(0)
    const failure = feed.getSnapshot().failure ?? ''
    expect(failure.endsWith('…')).toBe(true)
    expect(failure.length).toBe(201)
    feed.stop()
  })

  it('joins a read already in flight', async () => {
    let release: (() => void) | undefined
    const { fetchImpl, calls } = scriptedFetch([() => new Promise<Response>((resolve) => {
      release = () => { resolve(new Response(JSON.stringify(PAYLOAD), { status: 200 })) }
    })])
    const feed = createMeterFeed({ route: ROUTE, intervalMs: 60_000, fetchImpl })
    feed.refresh()
    feed.refresh()
    expect(calls()).toBe(1)
    release?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(feed.getSnapshot().payload).toEqual(PAYLOAD)
    feed.stop()
  })

  it('asks the host for a provider re-read only through refreshBalance', async () => {
    const { fetchImpl, methods } = scriptedFetch([() => new Response(JSON.stringify(PAYLOAD), { status: 200 })])
    const feed = createMeterFeed({ route: ROUTE, intervalMs: 1_000, fetchImpl })
    await vi.advanceTimersByTimeAsync(0)
    feed.refreshBalance()
    await vi.advanceTimersByTimeAsync(0)
    expect(methods()).toEqual(['GET', 'POST'])
    expect(feed.getSnapshot().payload).toEqual(PAYLOAD)
    feed.stop()
  })

  it('joins a second balance re-read while one is in flight', async () => {
    let release: (() => void) | undefined
    const { fetchImpl, calls } = scriptedFetch([
      () => new Response(JSON.stringify(PAYLOAD), { status: 200 }),
      () => new Promise<Response>((resolve) => {
        release = () => { resolve(new Response(JSON.stringify(PAYLOAD), { status: 200 })) }
      }),
    ])
    const feed = createMeterFeed({ route: ROUTE, intervalMs: 60_000, fetchImpl })
    await vi.advanceTimersByTimeAsync(0)
    feed.refreshBalance()
    feed.refreshBalance()
    expect(calls()).toBe(2)
    release?.()
    await vi.advanceTimersByTimeAsync(0)
    feed.stop()
  })

  it('stops polling and drops subscribers when stopped', async () => {
    const { fetchImpl, calls } = scriptedFetch([() => new Response(JSON.stringify(PAYLOAD), { status: 200 })])
    const feed = createMeterFeed({ route: ROUTE, intervalMs: 1_000, fetchImpl })
    const listener = vi.fn()
    feed.subscribe(listener)
    await vi.advanceTimersByTimeAsync(0)
    const after = calls()
    feed.stop()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(calls()).toBe(after)
    listener.mockClear()
    feed.refresh()
    feed.refreshBalance()
    await vi.advanceTimersByTimeAsync(0)
    expect(listener).not.toHaveBeenCalled()
  })
})
