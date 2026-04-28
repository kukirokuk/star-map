import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
