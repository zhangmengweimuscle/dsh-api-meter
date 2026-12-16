/**
 * Polling feed behind the panel: the browser half owns no transport of its own,
 * so this is the single place that calls the host route and publishes immutable
 * snapshots the renderer can bind with `useSyncExternalStore`.
 *
 * @module dsh-api-meter/src/client/feed
 */

import type { MeterStatus } from '../shared.ts'

/** What the panel renders between two successful reads. */
export interface MeterFeedSnapshot {
  /** Latest status payload, absent until the first successful read. */
  readonly payload?: MeterStatus
  /** Latest transport failure; absent once a read succeeds. */
  readonly failure?: string
  /** Whether a read is in flight right now. */
  readonly loading: boolean
}

/** Snapshot source the panel subscribes to. */
export interface MeterFeed {
  getSnapshot(): MeterFeedSnapshot
  subscribe(listener: () => void): () => void
  /** Read the host status now; a read already in flight is joined. */
  refresh(): void
  /** Make the host re-read the provider balance, then publish the fresh status. */
  refreshBalance(): void
  /** Stop the polling timer. */
  stop(): void
}

/** One feed's wiring. */
export interface MeterFeedOptions {
  /** Exact host route pathname. */
  readonly route: string
  /** Polling cadence in milliseconds. */
  readonly intervalMs: number
  /** Fetch implementation; tests inject one, production uses the global. */
  readonly fetchImpl?: typeof globalThis.fetch
}

/** Compact one failure for display. */
function failureText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.length > 200 ? `${message.slice(0, 200)}…` : message
}

/**
 * Create the polling feed.
 * @param options - route, cadence, and optional fetch override.
 * @returns the feed, already polling.
 */
export function createMeterFeed(options: MeterFeedOptions): MeterFeed {
  const doFetch = options.fetchImpl ?? globalThis.fetch
  const listeners = new Set<() => void>()
  let snapshot: MeterFeedSnapshot = { loading: true }
  let readInFlight: Promise<void> | undefined
  let balanceInFlight: Promise<void> | undefined
  let stopped = false

  const publish = (next: MeterFeedSnapshot): void => {
    snapshot = next
    for (const listener of listeners) listener()
  }

  const run = async (method: 'GET' | 'POST'): Promise<void> => {
    try {
      // Same-origin request: the browser attaches the session cookie, which the
      // host carrier requires before it answers. POST additionally makes the
      // host re-read the provider balance before it renders the payload.
      const response = await doFetch(options.route, {
        method,
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
      })
      if (!response.ok) {
        publish({ ...snapshot, failure: `HTTP ${String(response.status)}`, loading: false })
        return
      }
      const payload = await response.json() as MeterStatus
      publish({ payload, loading: false })
    } catch (error) {
      publish({ ...snapshot, failure: failureText(error), loading: false })
    }
  }

  const refresh = (): void => {
    if (stopped) return
    readInFlight ??= run('GET').finally(() => { readInFlight = undefined })
  }

  const refreshBalance = (): void => {
    if (stopped) return
    // A provider read is its own request, so joining one must not swallow a
    // second click; the host coalesces its own upstream reads anyway.
    balanceInFlight ??= run('POST').finally(() => { balanceInFlight = undefined })
  }

  refresh()
  const timer = setInterval(refresh, options.intervalMs)

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    refresh,
    refreshBalance,
    stop() {
      stopped = true
      clearInterval(timer)
      listeners.clear()
    },
  }
}
