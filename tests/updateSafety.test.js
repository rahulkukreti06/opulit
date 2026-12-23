import test from 'node:test'
import assert from 'node:assert/strict'

test('idle Razorpay frames do not block reloads, but payments and edits do', async t => {
  let onMutation
  const events = {}
  globalThis.window = {}
  globalThis.document = {
    addEventListener(name, handler) { events[name] = handler },
    querySelector(selector) { return selector.includes('razorpay') ? { hidden: true } : null },
  }
  globalThis.MutationObserver = class {
    constructor(callback) { onMutation = callback }
    observe() {}
  }
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
    delete globalThis.MutationObserver
  })

  const { updateSafety } = await import('../src/pwa/updateSafety.js')
  onMutation()
  assert.equal(updateSafety.isSafe(), true)

  const finish = updateSafety.begin(Symbol('razorpay-checkout'))
  onMutation()
  assert.equal(updateSafety.isSafe(), false)
  finish()
  onMutation()
  assert.equal(updateSafety.isSafe(), true)

  const form = { isConnected: true }
  events.input({ target: { closest: () => form } })
  onMutation()
  assert.equal(updateSafety.isSafe(), false)
  form.isConnected = false
  onMutation()
  assert.equal(updateSafety.isSafe(), true)
})
