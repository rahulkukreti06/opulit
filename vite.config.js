import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['opulit-icon-192.png', 'opulit-icon-512.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Opulit', short_name: 'Opulit', description: 'All-in-one business management software.',
        start_url: '/dashboard', scope: '/', display: 'standalone', theme_color: '#424242', background_color: '#ffffff',
        icons: [
          { src: '/opulit-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/opulit-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/opulit-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/opulit-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Static build output only. There are intentionally no runtime API caches.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,avif,woff2}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true, clientsClaim: false, skipWaiting: false,
        navigateFallback: '/index.html', navigateFallbackDenylist: [/^\/api\//],
      },
      devOptions: { enabled: false },
      // Vite 8 runs this after it has finished writing the client bundle.
      integration: { closeBundleOrder: 'post' },
    }),
  ],
  build: {
    cssMinify: false,
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
