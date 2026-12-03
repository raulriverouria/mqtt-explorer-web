import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  base: '/mqtt-explorer/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
  server: {
    port: 5173,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    // La CSP no permite fuentes en data:, así que no se incrusta ningún recurso
    assetsInlineLimit: 0,
    // Las librerías van en ficheros propios: ninguno supera los 500 kB y el
    // navegador conserva en caché los que no cambian entre versiones
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'mqtt', test: /node_modules[\\/]mqtt[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|zustand|use-sync-external-store)[\\/]/ },
          ],
        },
      },
    },
  },
})