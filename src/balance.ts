/**
 * Provider balance reader. DeepSeek publishes the account balance at
 * `GET {baseURL}/user/balance` with the same bearer credential as the model
 * requests; this module owns the exact request, the defensive decode, and the
 * failure text the panel renders.
 *
 * @module dsh-api-meter/src/balance
 */

import type { BalanceLine, BalanceView } from './shared.ts'

/** Largest balance body this client will read. */
const MAX_BODY_BYTES = 64 * 1024

/** Longest failure text kept for display. */
const MAX_MESSAGE_LENGTH = 300

/** One balance read. */
export interface BalanceQuery {
  /** Provider API root, possibly carrying a deployment path prefix. */
  readonly baseURL: string
  /** Endpoint path appended to the root. */
  readonly path: string
  /** Bearer credential value. */
  readonly apiKey: string
  /** Deadline for the whole read. */
  readonly timeoutMs: number
  /** Caller cancellation, observed for the whole read. */
  readonly signal?: AbortSignal
  /** Fetch implementation; tests inject one, production uses the global. */
  readonly fetchImpl?: typeof globalThis.fetch
}

/** Result of decoding one provider payload. */
export type BalanceDecode =
  | { readonly ok: true; readonly isAvailable: boolean; readonly lines: readonly BalanceLine[] }
  | { readonly ok: false; readonly message: string }

/**
 * Join the endpoint path onto the API root without dropping a root prefix.
 * @param baseURL - provider API root.
 * @param path - endpoint path beginning with `/`.
 * @returns the absolute request URL.
 */
export function balanceUrl(baseURL: string, path: string): string {
  return `${baseURL.replace(/\/+$/u, '')}${path.startsWith('/') ? path : `/${path}`}`
}

/** Shorten an arbitrary failure text for display. */
function shorten(text: string): string {
  const trimmed = text.trim().replace(/\s+/gu, ' ')
  return trimmed.length > MAX_MESSAGE_LENGTH ? `${trimmed.slice(0, MAX_MESSAGE_LENGTH)}…` : trimmed
}

/** Read one provider value as the decimal string the API documents. */
function lineOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return undefined
}

/**
 * Decode the documented `{ is_available, balance_infos }` payload.
 * @param payload - parsed JSON, however malformed.
 * @returns the decoded lines, or a message naming what was wrong.
 */
export function decodeBalance(payload: unknown): BalanceDecode {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return { ok: false, message: 'balance response is not a JSON object' }
  }
  const record = payload as Record<string, unknown>
  const infos = record['balance_infos']
  if (!Array.isArray(infos) || infos.length === 0) {
    return { ok: false, message: 'balance response carries no balance_infos' }
  }
  const lines: BalanceLine[] = []
  for (const entry of infos) {
    if (typeof entry !== 'object' || entry === null) {
      return { ok: false, message: 'balance_infos entry is not an object' }
    }
    const info = entry as Record<string, unknown>
    const total = lineOf(info['total_balance'])
    if (total === undefined) return { ok: false, message: 'balance_infos entry has no total_balance' }
    lines.push({
      currency: typeof info['currency'] === 'string' ? info['currency'] : '?',
      total,
      granted: lineOf(info['granted_balance']) ?? '0',
      toppedUp: lineOf(info['topped_up_balance']) ?? '0',
    })
  }
  return { ok: true, isAvailable: record['is_available'] !== false, lines }
}

/**
 * Read the provider balance once.
 *
 * Every failure is a value, never a throw: the panel renders the last known
 * balance beside the failure instead of losing both.
 * @param query - endpoint, credential, and deadline.
 * @returns the balance view for this read.
 */
export async function fetchBalance(query: BalanceQuery): Promise<BalanceView> {
  const doFetch = query.fetchImpl ?? globalThis.fetch
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('timeout')), query.timeoutMs)
  const forward = (): void => controller.abort(query.signal?.reason)
  if (query.signal !== undefined) {
    if (query.signal.aborted) forward()
    else query.signal.addEventListener('abort', forward, { once: true })
  }
  const fetchedAt = Date.now()
  try {
    const response = await doFetch(balanceUrl(query.baseURL, query.path), {
      method: 'GET',
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${query.apiKey}`,
      },
      signal: controller.signal,
    })
    const body = await response.text()
    if (!response.ok) {
      const detail = body.length > 0 && body.length <= MAX_BODY_BYTES ? `: ${shorten(body)}` : ''
      return { state: 'error', message: `provider returned HTTP ${String(response.status)}${detail}`, fetchedAt }
    }
    if (body.length > MAX_BODY_BYTES) {
      return { state: 'error', message: 'balance response is larger than the accepted bound', fetchedAt }
    }
    let payload: unknown
    try {
      payload = JSON.parse(body)
    } catch {
      return { state: 'error', message: 'balance response is not valid JSON', fetchedAt }
    }
    const decoded = decodeBalance(payload)
    if (!decoded.ok) return { state: 'error', message: decoded.message, fetchedAt }
    return { state: 'ok', isAvailable: decoded.isAvailable, lines: decoded.lines, fetchedAt }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return {
      state: 'error',
      message: shorten(reason.length > 0 ? reason : 'balance request failed'),
      fetchedAt,
    }
  } finally {
    clearTimeout(timer)
    query.signal?.removeEventListener('abort', forward)
  }
}
