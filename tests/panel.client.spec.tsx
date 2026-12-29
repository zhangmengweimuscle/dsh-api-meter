// @vitest-environment jsdom
// The panel is a pure presentation over the injected face: these specs pin what
// each state renders and which verb each control calls.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyTotals } from '../src/accounting.ts'
import { ApiMeterPanel, type ApiMeterPanelProps } from '../src/client/ApiMeterPanel.tsx'
import type { MeterFeedSnapshot } from '../src/client/feed.ts'
import { en, zh } from '../src/client/locales.ts'
import { RAIL_CLASS } from '../src/client/styles.ts'
import type { MeterStatus } from '../src/shared.ts'

/**
 * Namespace-bound translate stub: the same `{name}` interpolation the locale
 * runtime performs, without pulling its (client-side) test runtime in.
 */
function translate(dictionary: Record<string, string>) {
  return (key: string, params?: Record<string, unknown>): string => {
    const template = dictionary[key] ?? key
    if (params === undefined) return template
    return template.replace(/\{(\w+)\}/gu, (match, name: string) =>
      name in params ? String(params[name]) : match)
  }
}

const TOTALS = {
  requests: 3,
  inputTokens: 1_000,
  cacheReadTokens: 2_000,
  cacheWriteTokens: 0,
  outputTokens: 500,
  reasoningTokens: 25,
  totalTokens: 3_500,
}

/** One status payload with only the members under test varied. */
function status(balance: MeterStatus['balance'] = {
  state: 'ok',
  isAvailable: true,
  lines: [{ currency: 'CNY', total: '110.00', granted: '10.00', toppedUp: '100.00' }],
  fetchedAt: 0,
}): MeterStatus {
  return {
    generatedAt: 1_000,
    route: '/api-meter/status',
    accounting: {
      requests: 3,
      since: 0,
      lastActivityAt: 500,
      totals: TOTALS,
      byModel: [{ provider: 'deepseek', model: 'deepseek-flash', totals: TOTALS }],
      tokensPerMinute: 1_500,
      cost: { currency: 'CNY', amount: 0.42, unpricedModels: ['gpt-5'] },
    },
    balance,
  }
}

/** Props as the sidebar action receives them. */
function props(
  snapshot: MeterFeedSnapshot,
  options: {
    wide?: boolean
    dictionary?: typeof en | typeof zh
    onRead?: () => void
    onRefreshBalance?: () => void
  } = {},
): ApiMeterPanelProps {
  const useMeter = <S,>(select: (value: MeterFeedSnapshot) => S): S => select(snapshot)
  return {
    wide: options.wide ?? true,
    useMeter,
    onRead: options.onRead ?? ((): void => {}),
    onRefreshBalance: options.onRefreshBalance ?? ((): void => {}),
    t: translate(options.dictionary ?? en),
  } as unknown as ApiMeterPanelProps
}

afterEach(() => { cleanup() })

describe('ApiMeterPanel trigger', () => {
  it('renders the compact figures and no panel', () => {
    const { container } = render(<ApiMeterPanel {...props({ payload: status(), loading: false })} />)
    expect(screen.getByRole('button', { name: en['trigger.aria'] }).textContent)
      .toContain('3.5k tok · 110.00 CNY')
    expect(container.querySelector(`.${RAIL_CLASS}`)).toBeNull()
    expect(screen.queryByRole('region', { name: en['panel.title'] })).toBeNull()
  })

  it('omits the label spans in the collapsed rail', () => {
    const { container } = render(<ApiMeterPanel {...props({ payload: status(), loading: false }, { wide: false })} />)
    expect(container.querySelector(`.${RAIL_CLASS}`)).not.toBeNull()
    expect(screen.getByRole('button', { name: en['trigger.aria'] }).textContent).toBe('')
  })

  it('shows an unknown figure before the first payload', () => {
    render(<ApiMeterPanel {...props({ loading: true })} />)
    expect(screen.getByRole('button', { name: en['trigger.aria'] }).textContent).toContain('—')
  })
})

describe('ApiMeterPanel body', () => {
  it('opens and closes on the trigger', () => {
    render(<ApiMeterPanel {...props({ payload: status(), loading: false })} />)
    const trigger = screen.getByRole('button', { name: en['trigger.aria'] })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const panel = screen.getByRole('region', { name: en['panel.title'] })
    expect(panel.textContent).toContain('deepseek-flash')
    expect(panel.textContent).toContain('3,500')
    expect(panel.textContent).toContain('1.5k tok/min')
    expect(panel.textContent).toContain('0.42 CNY')
    expect(panel.textContent).toContain('gpt-5')
    expect(panel.textContent).toContain('110.00')
    fireEvent.click(trigger)
    expect(screen.queryByRole('region', { name: en['panel.title'] })).toBeNull()
  })

  it('closes on an outside pointerdown, Escape, and keeps inside clicks open', () => {
    render(<ApiMeterPanel {...props({ payload: status(), loading: false })} />)
    const trigger = screen.getByRole('button', { name: en['trigger.aria'] })
    fireEvent.click(trigger)
    const panel = screen.getByRole('region', { name: en['panel.title'] })
    fireEvent.pointerDown(panel)
    expect(screen.queryByRole('region', { name: en['panel.title'] })).not.toBeNull()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('region', { name: en['panel.title'] })).toBeNull()
    fireEvent.click(trigger)
    expect(screen.queryByRole('region', { name: en['panel.title'] })).not.toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('region', { name: en['panel.title'] })).toBeNull()
  })

  it('keeps the panel after its trigger in tab order and returns focus on Escape', () => {
    render(<ApiMeterPanel {...props({ payload: status(), loading: false })} />)
    const trigger = screen.getByRole('button', { name: en['trigger.aria'] })
    fireEvent.click(trigger)
    const refresh = screen.getByRole('button', { name: en['panel.refresh'] })
    const panel = screen.getByRole('region', { name: en['panel.title'] })
    expect(trigger.getAttribute('aria-controls')).toBe(panel.id)
    expect(screen.getAllByRole('button')).toEqual([trigger, refresh])
    refresh.focus()
    expect(document.activeElement).toBe(refresh)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('region', { name: en['panel.title'] })).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(trigger.getAttribute('aria-controls')).toBeNull()
  })

  it('re-reads the status on open and the balance only on the refresh button', () => {
    const onRead = vi.fn()
    const onRefreshBalance = vi.fn()
    render(<ApiMeterPanel {...props({ payload: status(), loading: false }, { onRead, onRefreshBalance })} />)
    expect(onRead).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: en['trigger.aria'] }))
    expect(onRead).toHaveBeenCalledTimes(1)
    expect(onRefreshBalance).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: en['panel.refresh'] }))
    expect(onRefreshBalance).toHaveBeenCalledTimes(1)
    // Opening the panel never turns into an upstream provider read.
    expect(onRead).toHaveBeenCalledTimes(1)
  })

  it('shows the loading note before the first payload', () => {
    render(<ApiMeterPanel {...props({ loading: true })} />)
    fireEvent.click(screen.getByRole('button', { name: en['trigger.aria'] }))
    expect(screen.getByRole('region', { name: en['panel.title'] }).textContent).toContain(en['panel.loading'])
  })

  it('announces a failed read', () => {
    render(<ApiMeterPanel {...props({ loading: false, failure: 'HTTP 401' })} />)
    fireEvent.click(screen.getByRole('button', { name: en['trigger.aria'] }))
    expect(screen.getByRole('alert').textContent).toBe('Read failed: HTTP 401')
  })

  it('renders an empty accounting section in Chinese', () => {
    const base = status()
    render(<ApiMeterPanel {...props({
      loading: false,
      payload: {
        ...base,
        accounting: {
          requests: 0,
          since: 0,
          totals: emptyTotals(),
          byModel: [],
          tokensPerMinute: 0,
        },
      },
    }, { dictionary: zh })} />)
    fireEvent.click(screen.getByRole('button', { name: zh['trigger.aria'] }))
    const panel = screen.getByRole('region', { name: zh['panel.title'] })
    expect(panel.textContent).toContain(zh['panel.empty'])
    expect(panel.textContent).not.toContain(zh['panel.reasoning'])
    expect(panel.textContent).not.toContain(zh['panel.cost'])
  })

  it('renders each balance state', () => {
    const cases: readonly { balance: MeterStatus['balance']; expected: string }[] = [
      { balance: { state: 'pending' }, expected: en['panel.balancePending'] },
      { balance: { state: 'unconfigured', message: 'DEEPSEEK_API_KEY' }, expected: 'DEEPSEEK_API_KEY' },
      { balance: { state: 'error', message: 'HTTP 500' }, expected: 'HTTP 500' },
      {
        balance: {
          state: 'ok',
          isAvailable: false,
          lines: [{ currency: 'CNY', total: '0.00', granted: '0.00', toppedUp: '0.00' }],
          fetchedAt: 1_000,
        },
        expected: en['panel.balanceUnavailable'],
      },
    ]
    for (const { balance, expected } of cases) {
      const view = render(<ApiMeterPanel {...props({ payload: status(balance), loading: false })} />)
      fireEvent.click(screen.getByRole('button', { name: en['trigger.aria'] }))
      expect(screen.getByRole('region', { name: en['panel.title'] }).textContent).toContain(expected)
      view.unmount()
    }
  })
})
