/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// DoxDock is a 100% client-side static app. No dev/prod proxy, no external hosts.
// The service worker precaches every asset so the app runs fully offline.
export default defineConfig({
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
  },
  // onnxruntime-web ships two entry variants per subpath, selected by the
  // `onnxruntime-web-use-extern-wasm` export condition. The default "bundle"
  // variants inline emscripten glue with a literal `new URL("*.wasm",
  // import.meta.url)`, which Vite rewrites into dist/assets as a duplicate of
  // the files already served from /ort/ (issue #133). The extern-wasm variants
  // load glue + wasm at runtime from ort.env.wasm.wasmPaths instead, so nothing
  // is emitted — the single copy in public/ort/ is the only one deployed.
  resolve: {
    conditions: ['onnxruntime-web-use-extern-wasm'],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{js,jsx}'],
    setupFiles: ['./src/test/setup.js'],
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Precache everything the app needs, including the pdf.js worker and wasm.
      workbox: {
        importScripts: ['share-target.js'],
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,woff,woff2,wasm,onnx,gz}'],
        // The contributor-badge page is a standalone, online-only page; keep its
        // page and its (large, avatar-laden) data file out of the app precache
        // so every user isn't forced to download them.
        globIgnores: ['**/contributor.html', '**/contributor.data.js', '**/models/colorize/**'],
        maximumFileSizeToCacheInBytes: 30 * 1024 * 1024,
        // Never fall back to the network for navigations — offline-first.
        navigateFallback: 'index.html',
        // ...except the standalone contributor-badge page, which is its own
        // static HTML (public/contributor.html) and must not be replaced by the
        // app shell.
        navigateFallbackDenylist: [/^\/contributor/],
      },
      includeAssets: ['favicon.svg', 'apple-touch-icon-180.png'],
      manifest: {
        name: 'DoxDock — Local Document & Image Tools',
        short_name: 'DoxDock',
        description:
          'Offline-first document & image utilities. Nothing you upload ever leaves your machine.',
        theme_color: '#0b1018',
        background_color: '#0b1018',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        share_target: {
          action: './share',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            files: [{ name: 'file', accept: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] }],
          },
        },
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2020',
    // Split the heavy libraries so the initial load stays small.
    rollupOptions: {
      output: {
        manualChunks: {
          pdfjs: ['pdfjs-dist'],
          pdflib: ['pdf-lib'],
          docx: ['docx', 'mammoth'],
        },
      },
    },
  },
})
