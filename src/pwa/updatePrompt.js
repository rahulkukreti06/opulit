// Each tab waits for its own forms and payments, even if another tab activates first.
export function watchUpdates({ register, workers, page, browser, isSafe, show, release }) {
  let registration
  let controller = workers?.controller
  let pending
  let latest
  let disposed = false
  let checking = false
  let manualActivation = false
  let phase = 'idle'
  let timer
  const canApply = () => !disposed && isSafe() && page.visibilityState === 'visible' && browser.navigator?.onLine !== false

  function fallback() {
    if (disposed) return
    browser.clearTimeout(timer)
    phase = 'failed'
    show('retry')
  }

  function start(next) {
    browser.clearTimeout(timer)
    phase = next
    timer = browser.setTimeout(fallback, 15_000)
  }

  function reload(manual) {
    // If a reload served the same stale bundle, offer a button instead of looping.
    try {
      const key = 'opulit-last-auto-reload'
      if (!manual && release && browser.sessionStorage.getItem(key) === release) return fallback()
      if (release) browser.sessionStorage.setItem(key, release)
    } catch {
      // Storage can be disabled in private browsing.
      if (!manual && !pending) return fallback()
    }
    start('reloading')
    browser.location.reload()
  }

  function resume(manual = false) {
    if (!canApply() || phase === 'reloading' || phase === 'activating') return
    if (!manual && (phase === 'failed' || phase === 'later')) return
    if (registration?.waiting) {
      manualActivation = manual
      pending = registration.waiting
      start('activating')
      activate().catch(() => { if (phase === 'activating') fallback() })
    } else if (pending && pending === workers?.controller) {
      reload(manual)
    } else if (manual || (latest && !controller)) {
      reload(manual)
    } else if (latest && phase === 'idle') {
      // Allow the new worker time to download and precache the release.
      start('downloading')
    }
  }

  function controlled() {
    const previous = controller
    controller = workers.controller
    if (!previous || previous === controller || !controller || phase === 'reloading') return
    browser.clearTimeout(timer)
    const manual = manualActivation && pending === controller
    manualActivation = false
    pending = controller
    phase = 'idle'
    show(null)
    resume(manual)
  }

  async function checkRelease() {
    if (!release) return
    try {
      const response = await browser.fetch('/version.json', { cache: 'no-store' })
      if (!response.ok || disposed) return
      const data = await response.json()
      if (disposed || typeof data.release !== 'string') return
      latest = data.release !== release
      if (latest) resume()
    } catch {
      // An unavailable version endpoint alone is not evidence of an update.
    }
  }

  async function check() {
    if (disposed || page.visibilityState !== 'visible') return
    resume()
    if (checking || phase === 'reloading') return
    checking = true
    try {
      await Promise.all([checkRelease(), registration?.update().catch(() => {})])
      resume()
    } finally {
      checking = false
    }
  }

  workers?.addEventListener('controllerchange', controlled)
  const activate = register({
    immediate: true,
    onRegisteredSW(_url, value) { registration = value; check() },
    onNeedRefresh() { resume() },
    // controllerchange handles both local and cross-tab activation.
    onNeedReload() {},
    onRegisterError(error) { console.warn('PWA registration failed', error); check() },
  })
  if (!workers) check()
  const interval = browser.setInterval(check, 60_000)
  page.addEventListener('visibilitychange', check)
  browser.addEventListener('focus', check)
  browser.addEventListener('online', check)

  return {
    resume,
    reload() {
      if (phase !== 'failed' || !canApply()) return
      show('applying')
      resume(true)
    },
    later() {
      if (phase !== 'failed') return
      phase = 'later'
      show(null)
      timer = browser.setTimeout(fallback, 30 * 60_000)
    },
    dispose() {
      disposed = true
      browser.clearTimeout(timer)
      browser.clearInterval(interval)
      workers?.removeEventListener('controllerchange', controlled)
      page.removeEventListener('visibilitychange', check)
      browser.removeEventListener('focus', check)
      browser.removeEventListener('online', check)
    },
  }
}
