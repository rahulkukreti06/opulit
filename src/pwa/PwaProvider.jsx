import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { updateSafety } from './updateSafety'
import './pwa.css'

const PwaContext = createContext({ canInstall: false, install: () => {}, installHelp: '', isInstalled: false })
const UPDATE_INTERVAL = 5 * 60 * 1000
const IDLE_BEFORE_APPLY = 12 * 1000

function standalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
}

function installInstructions() {
  const agent = navigator.userAgent
  if (/iPad|iPhone|iPod/.test(agent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'Open this page in Safari, tap Share, then Add to Home Screen.'
  if (/Android/i.test(agent)) return 'Open your browser menu (⋮), then tap Install app or Add to Home screen. If Opulit is already installed, open it from your apps.'
  return 'Open your browser menu and choose Install Opulit or Install app.'
}

export function PwaProvider({ children }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [isInstalled, setInstalled] = useState(() => typeof window !== 'undefined' && standalone())
  const [installHelp, setInstallHelp] = useState('')
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine)
  const [safe, setSafe] = useState(updateSafety.isSafe())
  const updateAvailable = useRef(false)
  const controllerChanged = useRef(false)
  const updateServiceWorker = useRef(() => {})
  const applyTimer = useRef(null)

  const safelyReload = useCallback(() => {
    if (!updateAvailable.current || !updateSafety.isSafe() || document.visibilityState !== 'visible') return
    const lastReload = Number(sessionStorage.getItem('opulit-pwa-reload-at') || 0)
    if (Date.now() - lastReload < 10000) return
    sessionStorage.setItem('opulit-pwa-reload-at', String(Date.now()))
    if (controllerChanged.current) {
      controllerChanged.current = false
      window.location.reload()
      return
    }
    updateAvailable.current = false
    updateServiceWorker.current(true)
  }, [])

  const reloadAfterControllerChange = useCallback(() => {
    // A different tab may have activated the waiting worker. Let each tab wait
    // for its own safe point before reloading into the newly controlled shell.
    updateAvailable.current = true
    controllerChanged.current = true
    if (!updateSafety.isSafe() || document.visibilityState !== 'visible') return
    const lastReload = Number(sessionStorage.getItem('opulit-pwa-reload-at') || 0)
    if (Date.now() - lastReload < 10000) return
    sessionStorage.setItem('opulit-pwa-reload-at', String(Date.now()))
    window.location.reload()
  }, [])

  const queueSafeActivation = useCallback(() => {
    window.clearTimeout(applyTimer.current)
    if (!updateAvailable.current || !updateSafety.isSafe()) return
    applyTimer.current = window.setTimeout(safelyReload, IDLE_BEFORE_APPLY)
  }, [safelyReload])

  useEffect(() => {
    const unregisterSafety = updateSafety.subscribe((state) => {
      setSafe(!state.busy && !state.dirty)
      if (!state.busy && !state.dirty) queueSafeActivation()
    })
    const onBeforeInstall = (event) => { event.preventDefault(); setDeferredPrompt(event); setInstallHelp('') }
    const onInstalled = () => { setInstalled(standalone()); setDeferredPrompt(null); setInstallHelp('Opulit is installed. Open it from your device’s apps.') }
    const onOnline = () => setOffline(false)
    const onOffline = () => setOffline(true)
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      unregisterSafety(); window.clearTimeout(applyTimer.current)
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [queueSafeActivation])

  useEffect(() => {
    let registration
    const check = () => registration?.update().catch(() => {})
    const onVisible = () => { if (document.visibilityState === 'visible') { check(); queueSafeActivation() } }
    const onFocus = () => { check(); queueSafeActivation() }
    const update = registerSW({
      immediate: true,
      onNeedRefresh() { updateAvailable.current = true; queueSafeActivation() },
      onRegisteredSW(_url, registered) { registration = registered; check() },
      onRegisterError(error) { console.warn('PWA registration failed', error) },
    })
    updateServiceWorker.current = update
    const interval = window.setInterval(check, UPDATE_INTERVAL)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onFocus)
    navigator.serviceWorker?.addEventListener('controllerchange', reloadAfterControllerChange)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onFocus)
      navigator.serviceWorker?.removeEventListener('controllerchange', reloadAfterControllerChange)
    }
  }, [queueSafeActivation, reloadAfterControllerChange])

  const install = useCallback(async () => {
    if (!deferredPrompt) { setInstallHelp(installInstructions()); return }
    setDeferredPrompt(null)
    try {
      await deferredPrompt.prompt()
      const result = await deferredPrompt.userChoice
      setInstallHelp(result.outcome === 'accepted' ? 'Installing Opulit…' : installInstructions())
    } catch {
      setInstallHelp(installInstructions())
    }
  }, [deferredPrompt])

  const value = useMemo(() => ({ canInstall: Boolean(deferredPrompt), install, installHelp, isInstalled, safe }), [deferredPrompt, install, installHelp, isInstalled, safe])
  return <PwaContext.Provider value={value}>{offline ? <OfflineScreen /> : children}</PwaContext.Provider>
}

function OfflineScreen() {
  return <main className="pwa-offline" role="alert"><div><div className="pwa-offline-mark">O</div><h1>You’re currently offline.</h1><p>Please check your internet connection to continue using Opulit.</p><button type="button" onClick={() => window.location.reload()}>Retry</button></div></main>
}

export function usePwa() { return useContext(PwaContext) }
export function useUpdateSafety() { return updateSafety }
