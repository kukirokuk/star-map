import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const KILLER_SW_SCRIPT = `
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.registration.unregister();
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        client.navigate(client.url);
      }
    } catch (e) {}
  })());
});
`

function cleanupStaleServiceWorkersPlugin() {
  return {
    name: 'cleanup-stale-service-workers',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = (req.url || '').split('?')[0]
        const isSwHeader = req.headers['service-worker'] === 'script'
        const isSwPath = /^\/(sw|service-worker|dev-sw|registerSW|workbox-[\w-]+)\.js$/i.test(urlPath)
        if (isSwHeader || isSwPath) {
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')
          res.end(KILLER_SW_SCRIPT)
          return
        }
        next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [cleanupStaleServiceWorkersPlugin(), react()],
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@react-three')
            || id.includes('node_modules/three')
            || id.includes('node_modules/postprocessing')) {
            return 'three-stack'
          }
          if (id.includes('node_modules/react')) {
            return 'react-vendor'
          }
          return null
        },
      },
    },
  },
})
