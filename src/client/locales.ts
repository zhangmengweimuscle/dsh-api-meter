/**
 * Panel dictionaries. The namespace is declared through `LocaleNamespaceMap`,
 * so `t` is key-checked at the component.
 *
 * @module dsh-api-meter/src/client/locales
 */

/** Locale namespace owned by this plugin. */
export const NS = 'api-meter'

/** Simplified Chinese copy. */
export const zh = {
  'trigger.aria': 'API 用量与余额',
  'trigger.label': 'API 用量',
  'panel.title': 'API 用量与余额',
  'panel.refresh': '立即刷新',
  'panel.loading': '读取中…',
  'panel.failed': '读取失败：{message}',
  'panel.empty': '还没有统计到模型请求',
  'panel.requests': '请求数',
  'panel.rate': '最近一分钟',
  'panel.input': '输入(未缓存)',
  'panel.cacheRead': '缓存命中',
  'panel.cacheWrite': '缓存写入',
  'panel.output': '输出',
  'panel.reasoning': '其中推理',
  'panel.total': '合计',
  'panel.cost': '预估费用',
  'panel.unpriced': '未配置单价的模型：{models}',
  'panel.byModel': '按模型',
  'panel.since': '统计起点',
  'panel.lastActivity': '最近活动',
  'panel.balance': '账户余额',
  'panel.balancePending': '尚未读取',
  'panel.balanceUnconfigured': '凭据未配置',
  'panel.balanceError': '读取失败',
  'panel.balanceUnavailable': '账户当前不可用',
  'panel.balanceTotal': '总额',
  'panel.granted': '赠送',
  'panel.toppedUp': '充值',
  'panel.readAt': '读取于 {time}',
  'unit.tokensPerMinute': 'tok/min',
  'unit.tokens': 'tok',
} satisfies Record<string, string>

/** Translation keys owned by this namespace. */
export type ApiMeterKey = keyof typeof zh

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** API usage and balance copy. */
    'api-meter': ApiMeterKey
  }
}

/** English copy. */
export const en = {
  'trigger.aria': 'API usage and balance',
  'trigger.label': 'API usage',
  'panel.title': 'API usage and balance',
  'panel.refresh': 'Refresh now',
  'panel.loading': 'Reading…',
  'panel.failed': 'Read failed: {message}',
  'panel.empty': 'No model request counted yet',
  'panel.requests': 'Requests',
  'panel.rate': 'Last minute',
  'panel.input': 'Input (uncached)',
  'panel.cacheRead': 'Cache read',
  'panel.cacheWrite': 'Cache write',
  'panel.output': 'Output',
  'panel.reasoning': 'reasoning',
  'panel.total': 'Total',
  'panel.cost': 'Estimated cost',
  'panel.unpriced': 'Models without a configured price: {models}',
  'panel.byModel': 'By model',
  'panel.since': 'Counting since',
  'panel.lastActivity': 'Last activity',
  'panel.balance': 'Account balance',
  'panel.balancePending': 'not read yet',
  'panel.balanceUnconfigured': 'credential unconfigured',
  'panel.balanceError': 'read failed',
  'panel.balanceUnavailable': 'account unavailable',
  'panel.balanceTotal': 'total',
  'panel.granted': 'granted',
  'panel.toppedUp': 'topped up',
  'panel.readAt': 'read at {time}',
  'unit.tokensPerMinute': 'tok/min',
  'unit.tokens': 'tok',
} satisfies Record<ApiMeterKey, string>
