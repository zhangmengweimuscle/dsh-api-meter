/**
 * The sidebar-foot API usage and balance action: a compact trigger that opens a
 * fixed popover above the sidebar footer.
 *
 * @module dsh-api-meter/src/client/ApiMeterPanel
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { formatCount, formatTokens } from '../report.ts'
import type { BalanceView, MeterStatus, TokenTotals } from '../shared.ts'
import type { ApiMeterFace } from './face.ts'
import { IconApiOutlineRegular, IconRefreshOutlineRegular } from './icons.tsx'
import {
  BADGE_CLASS, BADGE_COUNT_CLASS, BADGE_LABEL_CLASS, BODY_CLASS, ERROR_CLASS, HEADER_CLASS,
  ICON_BUTTON_CLASS, LAYER_CLASS, MODEL_CLASS, MODEL_HEAD_CLASS, MODEL_LINE_CLASS, NOTE_CLASS,
  PANEL_CLASS, RAIL_CLASS, ROW_CLASS, SECTION_CLASS, SECTION_TITLE_CLASS, TITLE_CLASS, VALUE_CLASS,
} from './styles.ts'
import { NS } from './locales.ts'
import { useDismissOnOutsidePointer } from './useDismissOnOutsidePointer.ts'

/** Full props of the sidebar footer action. */
export type ApiMeterPanelProps =
  PropsRuntime<'sidebar.footer.action'> & InjectFace<ApiMeterFace> & PropsLocale<typeof NS>

/** Local wall-clock rendering of one instant. */
function localTime(at: number): string {
  return new Date(at).toLocaleTimeString()
}

/** The one-figure balance summary shown in the trigger. */
function balanceFigure(balance: BalanceView): string {
  if (balance.state === 'pending') return '…'
  if (balance.state !== 'ok') return '—'
  const line = balance.lines[0]
  return line === undefined ? '—' : `${line.total} ${line.currency}`
}

/** One label/value line. */
function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className={ROW_CLASS}>
      <span>{label}</span>
      <span className={VALUE_CLASS}>{value}</span>
    </div>
  )
}

/** Read-only API usage and balance panel for the sidebar footer. */
export function ApiMeterPanel({ wide, useMeter, onRead, onRefreshBalance, t }: ApiMeterPanelProps) {
  const snapshot = useMeter(value => value)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const [anchor, setAnchor] = useState<{ left: number; bottom: number }>()
  const restoreTriggerFocus = useCallback(() => { triggerRef.current?.focus() }, [])

  // The panel is position: fixed (the sidebar clips overflow), so it hugs the
  // trigger through a measured offset instead of document flow.
  useLayoutEffect(() => {
    if (!open) return
    const place = (): void => {
      const rect = rootRef.current?.getBoundingClientRect()
      if (rect !== undefined) {
        setAnchor({ left: rect.left, bottom: window.innerHeight - rect.top + 8 })
      }
    }
    place()
    window.addEventListener('resize', place)
    return () => { window.removeEventListener('resize', place) }
  }, [open])

  useDismissOnOutsidePointer(rootRef, open, setOpen, restoreTriggerFocus)

  // Opening the panel only re-reads the host status: the provider's balance is
  // re-read by the explicit refresh button, so toggling the panel never turns
  // into a burst of upstream calls.
  useEffect(() => {
    if (open) onRead()
  }, [open, onRead])

  const status: MeterStatus | undefined = snapshot.payload
  const totals: TokenTotals | undefined = status?.accounting.totals
  const figure = totals === undefined
    ? '—'
    : `${formatTokens(totals.totalTokens)} ${t('unit.tokens')} · ${status === undefined ? '—' : balanceFigure(status.balance)}`

  return (
    <div
      ref={rootRef}
      className={wide ? LAYER_CLASS : `${LAYER_CLASS} ${RAIL_CLASS}`}
      data-api-meter
    >
      <button
        ref={triggerRef}
        type="button"
        className={BADGE_CLASS}
        aria-label={t('trigger.aria')}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-api-meter-trigger
        onClick={() => { setOpen(value => !value) }}
      >
        <IconApiOutlineRegular size={wide ? 16 : 18} />
        {wide && (
          <>
            <span className={BADGE_LABEL_CLASS}>{t('trigger.label')}</span>
            <span className={BADGE_COUNT_CLASS}>{figure}</span>
          </>
        )}
      </button>
      {open && anchor !== undefined && (
        <section id={panelId} className={PANEL_CLASS} style={anchor} aria-label={t('panel.title')}>
          <header className={HEADER_CLASS}>
            <span className={TITLE_CLASS}>{t('panel.title')}</span>
            <button
              type="button"
              className={ICON_BUTTON_CLASS}
              aria-label={t('panel.refresh')}
              onClick={onRefreshBalance}
            >
              <IconRefreshOutlineRegular size={14} />
            </button>
          </header>
          <div className={BODY_CLASS}>
            {snapshot.failure !== undefined && (
              <p className={ERROR_CLASS} role="alert">{t('panel.failed', { message: snapshot.failure })}</p>
            )}
            {status === undefined && snapshot.failure === undefined && (
              <p className={NOTE_CLASS}>{t('panel.loading')}</p>
            )}
            {status !== undefined && (
              <>
                <section className={SECTION_CLASS}>
                  <Row label={t('panel.requests')} value={formatCount(status.accounting.requests)} />
                  <Row
                    label={t('panel.rate')}
                    value={`${formatTokens(status.accounting.tokensPerMinute)} ${t('unit.tokensPerMinute')}`}
                  />
                  <Row label={t('panel.input')} value={formatCount(totals?.inputTokens ?? 0)} />
                  <Row label={t('panel.cacheRead')} value={formatCount(totals?.cacheReadTokens ?? 0)} />
                  <Row label={t('panel.cacheWrite')} value={formatCount(totals?.cacheWriteTokens ?? 0)} />
                  <Row label={t('panel.output')} value={formatCount(totals?.outputTokens ?? 0)} />
                  {(totals?.reasoningTokens ?? 0) > 0 && (
                    <Row label={t('panel.reasoning')} value={formatCount(totals?.reasoningTokens ?? 0)} />
                  )}
                  <Row label={t('panel.total')} value={formatCount(totals?.totalTokens ?? 0)} />
                  {status.accounting.cost !== undefined && (
                    <Row
                      label={t('panel.cost')}
                      value={`${status.accounting.cost.amount.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 4,
                      })} ${status.accounting.cost.currency}`}
                    />
                  )}
                  <Row label={t('panel.since')} value={localTime(status.accounting.since)} />
                  {status.accounting.lastActivityAt !== undefined && (
                    <Row
                      label={t('panel.lastActivity')}
                      value={localTime(status.accounting.lastActivityAt)}
                    />
                  )}
                </section>
                {status.accounting.cost !== undefined
                  && status.accounting.cost.unpricedModels.length > 0 && (
                  <p className={NOTE_CLASS}>
                    {t('panel.unpriced', { models: status.accounting.cost.unpricedModels.join(', ') })}
                  </p>
                )}
                <section className={SECTION_CLASS}>
                  <h3 className={SECTION_TITLE_CLASS}>{t('panel.byModel')}</h3>
                  {status.accounting.byModel.length === 0 && <p className={NOTE_CLASS}>{t('panel.empty')}</p>}
                  {status.accounting.byModel.map(entry => (
                    <div key={`${entry.provider}\u0000${entry.model}`} className={MODEL_CLASS}>
                      <div className={MODEL_HEAD_CLASS}>
                        <span>{entry.model}</span>
                        <span>{formatTokens(entry.totals.totalTokens)}</span>
                      </div>
                      <div className={MODEL_LINE_CLASS}>
                        {`${t('panel.input')} ${formatTokens(entry.totals.inputTokens)}`
                          + ` · ${t('panel.cacheRead')} ${formatTokens(entry.totals.cacheReadTokens)}`
                          + ` · ${t('panel.output')} ${formatTokens(entry.totals.outputTokens)}`
                          + (entry.provider.length > 0 ? ` · ${entry.provider}` : '')}
                      </div>
                    </div>
                  ))}
                </section>
                <section className={SECTION_CLASS}>
                  <h3 className={SECTION_TITLE_CLASS}>{t('panel.balance')}</h3>
                  {status.balance.state === 'pending' && <p className={NOTE_CLASS}>{t('panel.balancePending')}</p>}
                  {status.balance.state === 'unconfigured' && (
                    <p className={NOTE_CLASS}>
                      {`${t('panel.balanceUnconfigured')}: ${status.balance.message}`}
                    </p>
                  )}
                  {status.balance.state === 'error' && (
                    <p className={ERROR_CLASS} role="alert">
                      {`${t('panel.balanceError')}: ${status.balance.message}`}
                    </p>
                  )}
                  {status.balance.state === 'ok' && (
                    <>
                      {!status.balance.isAvailable && (
                        <p className={ERROR_CLASS}>{t('panel.balanceUnavailable')}</p>
                      )}
                      {status.balance.lines.map(line => (
                        <Row
                          key={`${line.currency}-${line.total}`}
                          label={line.currency}
                          value={`${t('panel.balanceTotal')} ${line.total}`
                            + ` (${t('panel.granted')} ${line.granted} / ${t('panel.toppedUp')} ${line.toppedUp})`}
                        />
                      ))}
                      <p className={NOTE_CLASS}>{t('panel.readAt', { time: localTime(status.balance.fetchedAt) })}</p>
                    </>
                  )}
                </section>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
