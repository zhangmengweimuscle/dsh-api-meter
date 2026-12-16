/**
 * The registrant-private share the panel receives: live snapshot source plus
 * the two actions it can trigger. Components never see the Cordis context, so
 * every host-facing capability crosses this face.
 *
 * @module dsh-api-meter/src/client/face
 */

import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { MeterFeedSnapshot } from './feed.ts'

/** Live facts and verbs the sidebar action receives. */
export interface ApiMeterFace {
  readonly hooks: {
    /** Polled usage and balance snapshots. */
    readonly meter: HostObservable<MeterFeedSnapshot>
  }
  /** Read the host status now, without asking the provider for a new balance. */
  readonly onRead: () => void
  /** Make the host re-read the provider balance before it answers. */
  readonly onRefreshBalance: () => void
}
