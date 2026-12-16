/**
 * Rolling-counter persistence: one small JSON file the plugin rewrites on a
 * debounce, so a restart continues the traffic totals instead of losing them.
 *
 * @module dsh-api-meter/src/ledger-store
 */

import { readFileSync } from 'node:fs'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { MeterLedger, type PersistedLedger } from './accounting.ts'

/** Permission bits for the counter file and its directory (user-private data). */
const FILE_MODE = 0o600
const DIR_MODE = 0o700

/**
 * Debounced writer for one counter file.
 *
 * Writes are best-effort: a failure is reported to the caller's logger and
 * never breaks accounting, because the in-memory counter stays authoritative
 * for the running process.
 */
export class LedgerStore {
  private timer: ReturnType<typeof setTimeout> | undefined
  private pending: PersistedLedger | undefined

  /**
   * @param path - absolute counter file path.
   * @param debounceMs - delay before a change reaches disk; `0` writes immediately.
   * @param onFailure - receives any write failure's message.
   */
  constructor(
    private readonly path: string,
    private readonly debounceMs: number,
    private readonly onFailure: (message: string) => void,
  ) {}

  /**
   * Read the counter file once at startup.
   * @param now - epoch milliseconds used when the file carries no start.
   * @returns the restored counter, or a fresh one when the file is absent or unusable.
   */
  load(now: number): MeterLedger {
    try {
      const raw = readFileSync(this.path, 'utf8')
      const restored = MeterLedger.restore(JSON.parse(raw), now)
      if (restored !== undefined) return restored
      this.onFailure(`ignoring an unusable counter file at ${this.path}`)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'ENOENT') {
        const reason = error instanceof Error ? error.message : String(error)
        this.onFailure(`reading the counter file failed: ${reason}`)
      }
    }
    return new MeterLedger(now)
  }

  /** Queue the newest counter state; the last value within the debounce wins. */
  schedule(state: PersistedLedger): void {
    this.pending = state
    if (this.timer !== undefined) return
    if (this.debounceMs === 0) {
      this.write()
      return
    }
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.write()
    }, this.debounceMs)
  }

  /** Write and clear the queued state, reporting failures instead of throwing. */
  private write(): void {
    const state = this.pending
    this.pending = undefined
    if (state === undefined) return
    void writeFileAtomic(this.path, `${JSON.stringify(state, undefined, 2)}\n`, {
      mode: FILE_MODE,
      dirMode: DIR_MODE,
    }).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error)
      this.onFailure(`writing the counter file failed: ${reason}`)
    })
  }

  /**
   * Write whatever is still queued and stop the debounce timer.
   * @param state - the newest counter state to persist before unloading.
   */
  flush(state: PersistedLedger): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    this.pending = state
    this.write()
  }
}
