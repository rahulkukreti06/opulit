import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { watchUpdates } from '../src/pwa/updatePrompt.js'

function setup(t, controller = {}, release) {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const workers = Object.assign(new EventTarget(), { controller })
  const registration = { update: async () => {}, waiting: null }
  const state = { reloads: 0, activations: 0, safe: true, prompt: null }
  const browser = Object.assign(new EventTarget(), {
    sessionStorage: { getItem() {}, setItem() {} },
    fetch: async () => ({ ok: true, json: async () => ({ release: "new" }) }),
    setInterval() {}, clearInterval() {},
    setTimeout(fn) { state.timeout = fn }, clearTimeout() { state.timeout = null },
    location: { reload() { state.reloads++ } },
  })
  const watcher = watchUpdates({
    page, workers, browser, release, isSafe: () => state.safe, show: value => { state.prompt = value },
    register(options) {
      options.onRegisteredSW('/sw.js', registration)
      state.offer = () => { registration.waiting = {}; options.onNeedRefresh() }
      return async () => { state.activations++ }
    },
  })
  t.after(watcher.dispose)
  state.control = () => {
    workers.controller = registration.waiting || {}
    registration.waiting = null
    workers.dispatchEvent(new Event('controllerchange'))
  }
  return Object.assign(state, watcher, { browser })
}

test('first install is silent and a new release activates automatically', t => {
  const app = setup(t, null)
  app.control()
  assert.equal(app.reloads, 0)
  app.offer()
  assert.equal(app.prompt, null)
  assert.equal(app.activations, 1)
  app.control()
  assert.equal(app.reloads, 1)
  assert.equal(app.prompt, null)
})

test('another tab activates while this tab is busy', t => {
  const app = setup(t)
  app.safe = false
  app.control()
  assert.equal(app.reloads, 0)
  app.safe = true
  app.resume()
  assert.equal(app.reloads, 1)
})

test('check safety both before and after activation', t => {
  const app = setup(t)
  app.safe = false
  app.offer()
  assert.equal(app.activations, 0)
  app.safe = true
  app.resume()
  assert.equal(app.activations, 1)
  app.safe = false
  app.control()
  assert.equal(app.reloads, 0)
  assert.equal(app.prompt, 'paused')
  app.safe = true
  app.resume()
  assert.equal(app.reloads, 1)
})

test('stalled activation offers a manual retry and allows postponement', t => {
  const app = setup(t)
  app.offer()
  app.timeout()
  assert.equal(app.prompt, 'retry')
  app.later()
  app.browser.dispatchEvent(new Event('focus'))
  assert.equal(app.prompt, null)
  app.timeout()
  app.reload()
  app.reload()
  assert.equal(app.activations, 2)
  app.control()
  assert.equal(app.reloads, 1)
})

test('a stale version without a waiting worker offers reload after the grace period', async t => {
  const app = setup(t, {}, 'old')
  await setImmediate()
  assert.equal(app.prompt, null)
  app.timeout()
  assert.equal(app.prompt, 'retry')
  await app.reload()
  assert.equal(app.reloads, 1)
})

test('More can request a fresh reload without any update notification', async t => {
  const app = setup(t)
  await app.reload()
  assert.equal(app.reloads, 1)
})

test('manual reload shows a paused notice and waits for outstanding work', async t => {
  const app = setup(t)
  app.safe = false
  await app.reload()
  assert.equal(app.prompt, 'paused')
  assert.equal(app.reloads, 0)
  app.safe = true
  await app.resume()
  assert.equal(app.reloads, 1)
})

test('a waiting update is visible even while automatic activation is blocked', t => {
  const app = setup(t)
  app.safe = false
  app.offer()
  assert.equal(app.prompt, 'paused')
  app.safe = true
  app.resume()
  assert.equal(app.activations, 1)
  app.control()
  assert.equal(app.reloads, 1)
})

test('a stale bundle cannot trigger a second automatic reload', t => {
  const app = setup(t, {}, 'old')
  app.browser.sessionStorage.getItem = () => 'old'
  app.control()
  assert.equal(app.reloads, 0)
  assert.equal(app.prompt, 'retry')
  app.reload()
  assert.equal(app.reloads, 1)
})
