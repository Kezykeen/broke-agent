import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { serverApiPlugin } from './src/vite-plugin-server-api.ts'

const rootDir = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss(), serverApiPlugin()],
  resolve: {
    alias: {
      '@broke-agent/contracts': path.resolve(rootDir, '../../packages/contracts/src/index.ts'),
      '@broke-agent/x402': path.resolve(rootDir, '../../packages/x402/src/index.ts'),
      '@broke-agent/executor': path.resolve(rootDir, '../../packages/executor/src/index.ts'),
      '@broke-agent/marketdata': path.resolve(rootDir, '../../packages/marketdata/src/index.ts'),
      '@broke-agent/marketdata/http': path.resolve(
        rootDir,
        '../../packages/marketdata/src/http.ts',
      ),
      // Prefer leaf entries — barrel `@broke-agent/server` pulls Node db into the browser.
      '@broke-agent/server/auth': path.resolve(
        rootDir,
        '../../packages/server/src/walletAuth.ts',
      ),
      '@broke-agent/server/types': path.resolve(
        rootDir,
        '../../packages/server/src/types.ts',
      ),
      '@broke-agent/server/http': path.resolve(rootDir, '../../packages/server/src/http.ts'),
      '@broke-agent/server': path.resolve(rootDir, '../../packages/server/src/index.ts'),
      '@broke-agent/db': path.resolve(rootDir, '../../packages/db/src/index.ts'),
    },
    dedupe: ['react', 'react-dom'],
  },
  server: {
    fs: {
      allow: [path.resolve(rootDir, '../..')],
    },
  },
  optimizeDeps: {
    include: ['wagmi', 'viem', '@tanstack/react-query'],
  },
})
