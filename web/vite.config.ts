import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'

// Build stamp (UTC, YYYYMMDDHHmm — the fleet's BUILD-stamp format).
// Baked into the bundle as __BUILD_STAMP__ and into the served HTML as
// <meta name="build-stamp">, so the running admin can detect a newer
// deployed build (see src/features/UpdateBanner.tsx).
const now = new Date()
const pad = (n: number) => String(n).padStart(2, '0')
const BUILD_STAMP = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`

// https://vitejs.dev/config/
// Two pages ship from this build:
//   index.html       — the public Fiddletown Events listing (site root)
//   admin/index.html — the SSA Admin app (served at /admin)
export default defineConfig({
  define: {
    __BUILD_STAMP__: JSON.stringify(BUILD_STAMP)
  },
  plugins: [
    react(),
    {
      name: 'build-stamp-meta',
      transformIndexHtml(html) {
        return html.replace(
          '<meta charset="UTF-8" />',
          `<meta charset="UTF-8" />\n    <meta name="build-stamp" content="${BUILD_STAMP}" />`
        )
      }
    }
  ],
  server: {
    port: 5173
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin/index.html')
      }
    }
  }
})
