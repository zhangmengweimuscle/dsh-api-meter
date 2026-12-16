/**
 * Human- and model-readable status text, shared by the `/usage` command, the
 * `api_meter` tool, and the periodic console line.
 *
 * @module dsh-api-meter/src/report
 */

import type { BalanceView, MeterStatus, TokenTotals } from './shared.ts'

/** Languages the report text is written in. */
export type ReportLocale = 'zh' | 'en'

interface Copy {
  readonly title: string
  readonly since: string
  readonly requests: string
  readonly rate: string
  readonly input: string
  readonly cacheRead: string
  readonly cacheWrite: string
  readonly output: string
  readonly reasoning: string
  readonly total: string
  readonly cost: string
  readonly unpriced: string
  readonly byModel: string
  readonly none: string
  readonly balance: string
  readonly balancePending: string
  readonly balanceUnconfigured: string
  readonly balanceError: string
  readonly balanceUnavailable: string
  readonly balanceTotal: string
  readonly balanceGranted: string
  readonly balanceToppedUp: string
  readonly lastActivity: string
}

const COPY: Record<ReportLocale, Copy> = {
  zh: {
    title: 'DSH API 用量',
    since: '统计起点',
    requests: '请求数',
    rate: '最近一分钟',
    input: '输入(未缓存)',
    cacheRead: '缓存命中',
    cacheWrite: '缓存写入',
    output: '输出',
    reasoning: '其中推理',
    total: '合计',
    cost: '预估费用',
    unpriced: '未定价模型',
    byModel: '按模型',
    none: '(无)',
    balance: '账户余额',
    balancePending: '尚未读取',
    balanceUnconfigured: '未配置凭据',
    balanceError: '读取失败',
    balanceUnavailable: '账户当前不可用',
    balanceTotal: '总额',
    balanceGranted: '赠送',
    balanceToppedUp: '充值',
    lastActivity: '最近活动',
  },
  en: {
    title: 'DSH API usage',
    since: 'Counting since',
    requests: 'Requests',
    rate: 'Last minute',
    input: 'Input (uncached)',
    cacheRead: 'Cache read',
    cacheWrite: 'Cache write',
    output: 'Output',
    reasoning: 'reasoning',
    total: 'Total',
    cost: 'Estimated cost',
    unpriced: 'Unpriced models',
    byModel: 'By model',
    none: '(none)',
    balance: 'Account balance',
    balancePending: 'not read yet',
    balanceUnconfigured: 'credential unconfigured',
    balanceError: 'read failed',
    balanceUnavailable: 'account unavailable',
    balanceTotal: 'total',
    balanceGranted: 'granted',
    balanceToppedUp: 'topped up',
    lastActivity: 'Last activity',
  },
}

/**
 * Render a token count compactly (`1.2M`, `12.3k`, `847`).
 * @param value - token count.
 * @returns the compact form.
 */
export function formatTokens(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const magnitude = Math.abs(value)
  if (magnitude >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`
  if (magnitude >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
  if (magnitude >= 1_000) return `${(value / 1_000).toFixed(1)}k`
  return String(Math.round(value))
}

/** Group an exact integer for the detail lines. */
export function formatCount(value: number): string {
  return Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : '—'
}

/** Local wall-clock rendering of one instant. */
function instant(at: number, locale: ReportLocale): string {
  return new Date(at).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US')
}

/** One `label: value` line, padded so the values align. */
function row(label: string, value: string, width: number): string {
  return `  ${label.padEnd(width)}  ${value}`
}

/** The bucket lines shared by the whole-status and per-model sections. */
function bucketRows(copy: Copy, totals: TokenTotals, width: number): string[] {
  const rows = [
    row(copy.input, formatCount(totals.inputTokens), width),
    row(copy.cacheRead, formatCount(totals.cacheReadTokens), width),
    row(copy.cacheWrite, formatCount(totals.cacheWriteTokens), width),
    row(copy.output, formatCount(totals.outputTokens), width),
  ]
  if (totals.reasoningTokens > 0) rows.push(row(copy.reasoning, formatCount(totals.reasoningTokens), width))
  rows.push(row(copy.total, formatCount(totals.totalTokens), width))
  return rows
}

/** The balance section: current lines, or the reason they are missing. */
function balanceSection(copy: Copy, locale: ReportLocale, balance: BalanceView, width: number): string[] {
  if (balance.state === 'pending') return [row(copy.balance, copy.balancePending, width)]
  if (balance.state === 'unconfigured') {
    return [row(copy.balance, `${copy.balanceUnconfigured}: ${balance.message}`, width)]
  }
  if (balance.state === 'error') {
    return [
      row(copy.balance, copy.balanceError, width),
      `    ${balance.message}`,
    ]
  }
  const rows = [row(copy.balance, instant(balance.fetchedAt, locale), width)]
  if (!balance.isAvailable) rows.push(`    ${copy.balanceUnavailable}`)
  for (const line of balance.lines) {
    rows.push(`    ${line.currency}: ${copy.balanceTotal} ${line.total}`
      + ` (${copy.balanceGranted} ${line.granted} / ${copy.balanceToppedUp} ${line.toppedUp})`)
  }
  return rows
}

/**
 * Render one status snapshot as plain text.
 * @param status - the payload the host route serves.
 * @param locale - report language.
 * @returns a multi-line report, ending without a trailing newline.
 */
export function formatMeterReport(status: MeterStatus, locale: ReportLocale): string {
  const copy = COPY[locale]
  const { accounting, balance } = status
  const width = 14
  const lines: string[] = [
    copy.title,
    row(copy.since, instant(accounting.since, locale), width),
    row(copy.requests, formatCount(accounting.requests), width),
    row(copy.rate, `${formatTokens(accounting.tokensPerMinute)} tok/min`, width),
    '',
    ...bucketRows(copy, accounting.totals, width),
  ]
  if (accounting.lastActivityAt !== undefined) {
    lines.push(row(copy.lastActivity, instant(accounting.lastActivityAt, locale), width))
  }
  if (accounting.cost !== undefined) {
    const amount = accounting.cost.amount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    })
    lines.push(row(copy.cost, `${amount} ${accounting.cost.currency}`, width))
    if (accounting.cost.unpricedModels.length > 0) {
      lines.push(row(copy.unpriced, accounting.cost.unpricedModels.join(', '), width))
    }
  }
  lines.push('', copy.byModel)
  if (accounting.byModel.length === 0) {
    lines.push(`  ${copy.none}`)
  } else {
    for (const entry of accounting.byModel) {
      const route = entry.provider.length > 0 ? `${entry.model} (${entry.provider})` : entry.model
      lines.push(`  ${route}`)
      lines.push(`    ${copy.input} ${formatTokens(entry.totals.inputTokens)}`
        + ` · ${copy.cacheRead} ${formatTokens(entry.totals.cacheReadTokens)}`
        + ` · ${copy.output} ${formatTokens(entry.totals.outputTokens)}`
        + ` · ${copy.total} ${formatTokens(entry.totals.totalTokens)}`)
    }
  }
  lines.push('', ...balanceSection(copy, locale, balance, width))
  return lines.join('\n')
}

/** The single console line the periodic logger prints. */
export function formatMeterLine(status: MeterStatus): string {
  const { accounting, balance } = status
  const balanceText = balance.state === 'ok'
    ? balance.lines.map(line => `${line.currency} ${line.total}`).join(' ') || 'n/a'
    : balance.state === 'pending' ? 'pending' : balance.state
  return `[api-meter] requests=${String(accounting.requests)}`
    + ` tokens=${formatTokens(accounting.totals.totalTokens)}`
    + ` rate=${formatTokens(accounting.tokensPerMinute)}/min`
    + ` balance=${balanceText}`
}
