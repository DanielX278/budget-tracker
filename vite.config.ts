import { resolve } from "path"
import os from "os"
import { defineConfig, type Plugin, type Connect } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

function detectLanIp(): string | null {
  const nets = os.networkInterfaces()
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address
      }
    }
  }
  return null
}

function attachLanMiddlewares(middlewares: Connect.Server, port: number) {
  middlewares.use('/__lan-url', (_req, res) => {
    const ip = detectLanIp()
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ url: ip ? `http://${ip}:${port}/` : null }))
  })

  // Dynamic companion manifest for local Wi-Fi dev server so "Add to Home Screen" preserves `#pair=...`
  middlewares.use('/__companion-manifest.webmanifest', (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://localhost')
    const pair = reqUrl.searchParams.get('pair')?.trim()
    const secret = reqUrl.searchParams.get('k')?.trim()
    const startUrl =
      pair && secret
        ? `/capture.html#pair=${encodeURIComponent(pair)}&k=${encodeURIComponent(secret)}`
        : '/capture.html'
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.end(
      JSON.stringify({
        name: 'Quick Capture',
        short_name: 'Quick Capture',
        description: 'Fast expense & receipt capture for Budget Tracker',
        start_url: startUrl,
        scope: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#0f172a',
        icons: [
          {
            src: '/favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
        ],
        share_target: {
          action: '/capture.html',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'share_title',
            text: 'share_text',
            url: 'share_url',
            files: [
              {
                name: 'receipt_images',
                accept: ['image/*'],
              },
            ],
          },
        },
      }),
    )
  })
}

function lanUrlPlugin(): Plugin {
  return {
    name: 'budget-tracker-lan-url',
    configureServer(server) {
      attachLanMiddlewares(server.middlewares, server.config.server.port ?? 5174)
    },
    configurePreviewServer(server) {
      attachLanMiddlewares(server.middlewares, server.config.preview.port ?? 5174)
    },
  }
}

function normalizeBasePath(raw?: string): string {
  const trimmed = (raw || '/').trim()
  if (!trimmed || trimmed === '/') return '/'
  const stripped = trimmed.replace(/^\/+|\/+$/g, '')
  return stripped ? `/${stripped}/` : '/'
}

// https://vite.dev/config/
export default defineConfig({
  base: normalizeBasePath(process.env.VITE_BASE_PATH),
  plugins: [react(), tailwindcss(), lanUrlPlugin()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'lucide-react', 'sonner'],
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        capture: resolve(__dirname, 'capture.html'),
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-')) {
            return 'charts';
          }
          if (id.includes('node_modules/sql.js')) {
            return 'sqlite';
          }
          if (id.includes('node_modules/peerjs')) {
            return 'peerjs';
          }
        },
      },
    },
  },
  server: {
    host: true,
    port: 5174,
    strictPort: true,
  },
  preview: {
    host: true,
    port: 5174,
    strictPort: true,
  },
})
