/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Installable web app + offline support. Registered manually in main.tsx (never inside the iOS app).
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'ChessPath',
        short_name: 'ChessPath',
        description: 'Adaptive chess trainer: daily puzzles, game review, endgames and human-like bots.',
        theme_color: '#1c1917',
        background_color: '#0c0a09',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app shell (code, styles, puzzles, opening book) is precached so ChessPath opens offline.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: '/index.html',
        // Engines are cached the first time they're used (Stockfish ~2 MB, ONNX Runtime ~15 MB).
        // The 46 MB Maia model is cached by the bot worker itself (Cache Storage), so it isn't stored twice.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/engine/') || url.pathname.startsWith('/ort/'),
            handler: 'CacheFirst',
            options: { cacheName: 'chesspath-engines-v1', expiration: { maxEntries: 10 } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      // The Maia worker uses ONNX Runtime's "external wasm" build: the .wasm is served once from
      // public/ort/ (copied by scripts/copy-engine.mjs) instead of being bundled a second time.
      'onnxruntime-web/wasm': fileURLToPath(new URL('./node_modules/onnxruntime-web/dist/ort.wasm.min.mjs', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
