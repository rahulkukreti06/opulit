import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { updateSafety } from './updateSafety'
import { watchUpdates } from './updatePrompt'
import './pwa.css'

const PwaContext = createContext({ canInstall: false, install: () => {}, installHelp: '', isInstalled: false })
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
  const [prompt, setPrompt] = useState(null)
  const updates = useRef(null)

  useEffect(() => {
    const unregisterSafety = updateSafety.subscribe(({ busy, dirty }) => {
      setSafe(!busy && !dirty)
      if (!busy && !dirty) updates.current?.resume()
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
      unregisterSafety()
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    const watcher = watchUpdates({
      register: registerSW, workers: navigator.serviceWorker, page: document, browser: window,
      isSafe: updateSafety.isSafe, show: setPrompt,
      release: import.meta.env.PROD && import.meta.env.OPULIT_RELEASE,
    })
    updates.current = watcher
    return () => watcher.dispose()
  }, [])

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

  const reloadApp = useCallback(() => updates.current?.reload(), [])
  const value = useMemo(() => ({ canInstall: Boolean(deferredPrompt), install, installHelp, isInstalled, safe, reloadApp }), [deferredPrompt, install, installHelp, isInstalled, safe, reloadApp])
  return <PwaContext.Provider value={value}>
    {offline ? <OfflineScreen /> : children}
    {!offline && prompt && <aside className="pwa-update" aria-label="Opulit update">
      <div role="status">
        <strong>{prompt === 'applying' ? 'Refreshing Opulit' : prompt === 'paused' ? 'Reload paused' : 'Update pending'}</strong>
        <p>{!safe ? 'Finish your payment or save and close open forms to reload.' : prompt === 'retry' ? 'The update didn’t finish. Reload to try again.' : 'Checking for the latest version…'}</p>
      </div>
      <div className="pwa-update-actions">
        <button type="button" disabled={prompt === 'applying'} onClick={() => updates.current.later()}>Later</button>
        <button type="button" disabled={!safe || prompt === 'applying'} onClick={reloadApp}>
          {prompt === 'applying' ? 'Reloading...' : 'Reload'}
        </button>
      </div>
    </aside>}
  </PwaContext.Provider>
}

function OfflineScreen() {
  return <main className="pwa-offline" role="alert"><div><div className="pwa-offline-mark">O</div><h1>You’re currently offline.</h1><p>Please check your internet connection to continue using Opulit.</p><button type="button" onClick={() => window.location.reload()}>Retry</button></div></main>
}

export function usePwa() { return useContext(PwaContext) }
export function useUpdateSafety() { return updateSafety }
