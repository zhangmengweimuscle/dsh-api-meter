/**
 * Smoke-test the built browser artifact without a browser.
 *
 * It replays the module-loader handoff exactly as the Web kernel performs it
 * (`window.__ModuleLoader__.load({ id, factory })`, platform modules answered
 * from the shared table) and then runs the plugin against a recording context.
 * This is the cheap check that the bundle contract, the declared `inject`, and
 * the slot registration still line up after a build.
 *
 * Usage: `node scripts/smoke-client-bundle.mjs`
 */

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const bundle = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')

/** Platform modules the bundle may request, answered from the shared table. */
const platform = new Map([
  ['react', require('react')],
  ['react/jsx-runtime', require('react/jsx-runtime')],
])

/** The fake DOM surface the stylesheet installer touches. */
const styleTags = []
globalThis.document = {
  createElement: () => ({
    attributes: {},
    textContent: '',
    setAttribute(name, value) { this.attributes[name] = value },
    remove: () => {},
  }),
  head: { appendChild: (tag) => { styleTags.push(tag) } },
}

/** Recorded status reads, so the half's transport contract is asserted too. */
const requests = []
globalThis.fetch = async (url, init) => {
  requests.push({ url: String(url), method: init?.method ?? 'GET', credentials: init?.credentials })
  return new Response(JSON.stringify({ generatedAt: 1, route: '/api/api-meter.status' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

let registration
globalThis.window = { __ModuleLoader__: { load: (entry) => { registration = entry } } }
new Function('window', bundle)(globalThis.window)

assert.ok(registration, 'the bundle must register itself through window.__ModuleLoader__')
assert.equal(registration.id, 'dsh-api-meter')

const plugin = registration.factory((specifier) => {
  const found = platform.get(specifier)
  if (found === undefined) throw new Error(`bundle required an unshared module: ${specifier}`)
  return found
})

assert.equal(typeof plugin.apply, 'function', 'the client half must export apply')
assert.deepEqual(plugin.inject, ['slots', 'locale'])

const dictionaries = []
const registrations = []
const disposers = []
const ctx = {
  effect: (callback) => {
    const dispose = callback()
    if (typeof dispose === 'function') disposers.push(dispose)
  },
  locale: { register: (ns, dicts) => { dictionaries.push([ns, dicts]) } },
  slots: {
    inject: (_key, callback) => { callback() },
    register: (definition, component) => { registrations.push({ definition, component }) },
  },
}

plugin.apply(ctx)

assert.deepEqual(dictionaries.map(([ns]) => ns), ['api-meter'])
assert.equal(styleTags.length, 1, 'the stylesheet must be injected once')
assert.equal(registrations.length, 1)
const [{ definition, component }] = registrations
assert.deepEqual(
  { name: definition.name, id: definition.id, locale: definition.locale },
  { name: 'sidebar.footer.action', id: 'api-meter', locale: 'api-meter' },
)
assert.equal(typeof component, 'function', 'the registration must carry the panel component')
assert.deepEqual(
  [...bundle.matchAll(/require\("([^"]+)"\)/gu)].map(match => match[1]).filter(specifier =>
    specifier.startsWith('@deepseek-ai/')),
  [],
  'the browser artifact must not load a DSH Client package as a module',
)

// The declared read contract: a same-origin GET of the exact status route on
// arrival, and a POST only when the panel asks for a provider re-read.
assert.deepEqual(requests, [
  { url: '/api/api-meter.status', method: 'GET', credentials: 'same-origin' },
])
const face = definition.inject()
assert.equal(typeof face.onRead, 'function')
assert.equal(typeof face.onRefreshBalance, 'function')
face.onRefreshBalance()
assert.deepEqual(requests[1], { url: '/api/api-meter.status', method: 'POST', credentials: 'same-origin' })
await new Promise(resolve => setTimeout(resolve, 0))
assert.equal(face.hooks.meter.getSnapshot().payload.route, '/api/api-meter.status')

// Unload exactly as the fiber would, so the polling timer does not keep the
// process alive and every effect is proven reversible.
for (const dispose of disposers.reverse()) dispose()

process.stdout.write('client bundle smoke test passed\n')
