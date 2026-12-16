/**
 * Smoke-test the built host half against a recording context.
 *
 * It proves the wiring a real composition provides — the session feed, the
 * injected credential/webServer/tools/commands children, and the status route
 * contract — plus the two facts a unit test cannot see: the counter file is
 * written, and the balance read uses the injected credential.
 *
 * Usage: `node scripts/smoke-host-plugin.mjs`
 */

import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { apply, Config } = await import('../lib/index.js')

assert.ok(Config !== undefined, 'the host half must export the config schema')

const directory = mkdtempSync(join(tmpdir(), 'api-meter-smoke-'))
const persistPath = join(directory, 'usage.json')

/** The provider answer the stubbed transport returns. */
const balanceBody = JSON.stringify({
  is_available: true,
  balance_infos: [{ currency: 'CNY', total_balance: '110.00', granted_balance: '10.00', topped_up_balance: '100.00' }],
})

let fetches = 0
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  fetches += 1
  assert.equal(String(url), 'https://api.deepseek.com/user/balance')
  assert.equal(init?.headers?.authorization, 'Bearer smoke-key')
  return new Response(balanceBody, { status: 200 })
}

const sessionHandlers = []
const routes = []
const tools = []
const commands = []
const disposers = []

const effect = (callback) => {
  const dispose = callback()
  if (typeof dispose === 'function') disposers.push(dispose)
}

const ctx = {
  effect,
  on: (event, handler) => { if (event === 'session/event') sessionHandlers.push(handler) },
  inject: (services, callback) => {
    const child = { effect }
    if (services.includes('credentials')) {
      child.credentials = { resolve: async () => ({ value: 'smoke-key', source: 'smoke' }) }
    }
    if (services.includes('connection')) {
      child.connection = { fetch: { register: (route) => { routes.push(route); return async () => {} } } }
    }
    if (services.includes('tools')) {
      child.tools = { register: (tool) => { tools.push(tool); return () => {} } }
    }
    if (services.includes('commands')) {
      child.commands = { register: (command) => { commands.push(command); return () => {} } }
    }
    callback(child)
  },
}

try {
  apply(ctx, { persistPath, balancePollMs: 60_000, reportLocale: 'en', prices: [{ model: 'deepseek-flash', input: 2, cacheRead: 0.5, output: 8 }] })

  assert.equal(sessionHandlers.length, 1, 'the plugin must observe the session feed')
  assert.equal(routes.length, 1)
  assert.deepEqual(
    { path: routes[0].path, methods: routes[0].methods, requestBody: routes[0].requestBody },
    { path: '/api/api-meter.status', methods: ['GET', 'POST'], requestBody: 'buffered' },
  )
  assert.equal(tools.length, 1)
  assert.equal(tools[0].name, 'api_meter')
  assert.equal(commands.length, 1)
  assert.equal(commands[0].name, 'usage')

  // One settled model attempt on the durable feed.
  sessionHandlers[0]({ id: 'smoke-session' }, {
    seq: 3,
    time: 3,
    type: 'assistant/message',
    data: {
      turn: 1,
      step: 1,
      usage: { inputTokens: 1_000, outputTokens: 500, cacheReadTokens: 2_000, totalTokens: 3_500 },
      stream: [],
      message: {
        id: 'message-3',
        role: 'assistant',
        content: [{ type: 'text', text: 'done' }],
        source: { kind: 'model', provider: 'deepseek', model: 'deepseek-flash' },
      },
    },
  })

  /** Drive the registered Fetch route and decode its payload. */
  const callRoute = async (method) => {
    const response = await routes[0].fetch(new Request('http://127.0.0.1:3080/api/api-meter.status', { method }))
    const text = await response.text()
    return { status: response.status, body: response.status === 200 ? JSON.parse(text) : text }
  }

  const status = await callRoute('GET')
  assert.equal(status.status, 200)
  assert.equal(status.body.route, '/api/api-meter.status')
  assert.equal(status.body.accounting.requests, 1)
  assert.deepEqual(status.body.accounting.totals, {
    requests: 1,
    inputTokens: 1_000,
    cacheReadTokens: 2_000,
    cacheWriteTokens: 0,
    outputTokens: 500,
    reasoningTokens: 0,
    totalTokens: 3_500,
  })
  assert.deepEqual(status.body.accounting.byModel, [{
    provider: 'deepseek',
    model: 'deepseek-flash',
    totals: status.body.accounting.totals,
  }])
  // 1M input, 2M cache read, 0.5M output pricing per million.
  assert.equal(status.body.accounting.cost.currency, 'CNY')
  assert.ok(status.body.accounting.cost.amount > 0)

  // A POST re-reads the provider balance and answers with the fresh figure. The
  // first POST may join the startup read, so the count is compared across the
  // second one.
  const refreshed = await callRoute('POST')
  assert.equal(refreshed.status, 200)
  assert.equal(refreshed.body.balance.state, 'ok')
  assert.equal(refreshed.body.balance.lines[0].total, '110.00')
  const settled = fetches
  await callRoute('POST')
  assert.ok(fetches > settled, 'a later POST must read the provider again')

  const toolResult = await tools[0].execute({ refresh: false })
  assert.match(toolResult.text, /DSH API usage/)
  assert.match(toolResult.text, /deepseek-flash \(deepseek\)/)
  assert.equal(tools[0].output.render({}, toolResult)[0].type, 'text')

  assert.deepEqual(commands[0].handler({}), { kind: 'success', text: toolResult.text })

  // The rolling counter reached disk on its debounce.
  await new Promise(resolve => setTimeout(resolve, 2_100))
  assert.ok(existsSync(persistPath), 'the counter file must be written')
  const persisted = JSON.parse(readFileSync(persistPath, 'utf8'))
  assert.equal(persisted.version, 1)
  assert.equal(persisted.totals.requests, 1)

  // Unloading flushes and stops every owned timer.
  for (const dispose of disposers.reverse()) dispose()
  // The unload flush is deliberately fire-and-forget, so let it land before the
  // temporary tree is removed.
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(JSON.parse(readFileSync(persistPath, 'utf8')).totals.totalTokens, 3_500)

  process.stdout.write('host plugin smoke test passed\n')
} finally {
  globalThis.fetch = realFetch
  rmSync(directory, { recursive: true, force: true })
}
