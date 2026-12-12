import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { PwaProvider } from './pwa/PwaProvider.jsx'
import './theme.css'
import Lenis from '@studio-freight/lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

if (typeof window !== 'undefined') {
  try {
    const savedDashboardTheme = localStorage.getItem('opulit-dashboard-theme') ?? localStorage.getItem('opulit-theme')
    document.documentElement.dataset.dashboardTheme = savedDashboardTheme === 'dark' ? 'dark' : 'light'
  } catch {
    document.documentElement.dataset.dashboardTheme = 'light'
  }

  window.addEventListener('storage', (event) => {
    if (event.key === 'opulit-dashboard-theme') document.documentElement.dataset.dashboardTheme = event.newValue === 'dark' ? 'dark' : 'light'
  })
  const lenis = new Lenis({
    duration: 1.2,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    gestureDirection: 'vertical',
    smooth: true,
  })

  ScrollTrigger.scrollerProxy(document.documentElement, {
    scrollTop(value) {
      if (arguments.length) {
        lenis.scrollTo(value, { immediate: true })
      }
      return lenis.scroll
    },
    getBoundingClientRect() {
      return {
        top: 0,
        left: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      }
    },
  })

  lenis.on('scroll', ScrollTrigger.update)

  gsap.ticker.add((time) => {
    lenis.raf(time * 1000)
  })

  gsap.ticker.lagSmoothing(0)
  // Expose Lenis instance to route-level code so we can programmatically
  // reset scroll on client-side navigation.
  // eslint-disable-next-line no-undef
  window.lenis = lenis
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <PwaProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </PwaProvider>
    </BrowserRouter>
  </StrictMode>,
)
