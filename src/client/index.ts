/**
 * dsh-api-meter browser half.
 *
 * It contributes one action to the sidebar footer: a trigger that opens the
 * usage/balance popover. The host status route is the only data source, so this
 * half owns no transport beyond the polling feed and no business state.
 *
 * @module dsh-api-meter/src/client
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { DEFAULT_STATUS_ROUTE } from '../shared.ts'
import { ApiMeterPanel } from './ApiMeterPanel.tsx'
import type { ApiMeterFace } from './face.ts'
import { createMeterFeed } from './feed.ts'
import { en, NS, zh } from './locales.ts'
import { installMeterStyles } from './styles.ts'

export type { ApiMeterFace } from './face.ts'
export type { MeterFeed, MeterFeedSnapshot } from './feed.ts'

/** Polling cadence of the status route: fast enough to feel live, cheap enough to leave open. */
const POLL_INTERVAL_MS = 5_000

/** Required services: the slot registry and the dictionary registry. */
export const inject = ['slots', 'locale']

/**
 * Register the dictionary, the stylesheet, and the sidebar action.
 * @param ctx - the browser plugin's context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'api-meter: dictionaries')
  ctx.effect(() => installMeterStyles(), 'api-meter: styles')

  const feed = createMeterFeed({ route: DEFAULT_STATUS_ROUTE, intervalMs: POLL_INTERVAL_MS })
  ctx.effect(() => () => { feed.stop() }, 'api-meter: polling')

  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: 'api-meter',
    locale: NS,
    inject: (): ApiMeterFace => ({
      hooks: { meter: feed },
      onRead: () => { feed.refresh() },
      onRefreshBalance: () => { feed.refreshBalance() },
    }),
  }, ApiMeterPanel))
}
