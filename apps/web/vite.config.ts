import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { serverApiPlugin } from './src/vite-plugin-server-api.ts'

const rootDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(rootDir, '../..')

export default defineConfig(({ mode }) => {
  // Repo-root .env (POSTGRES_URL, CDP, …) into process.env for /api middleware.
  const rootEnv = loadEnv(mode, repoRoot, '')
  for (const [key, value] of Object.entries(rootEnv)) {
    if (process.env[key] === undefined) process.env[key] = value
  }

  return {
    plugins: [react(), tailwindcss(), serverApiPlugin()],
    resolve: {
      alias: {
        '@broke-agent/contracts': path.resolve(rootDir, '../../packages/contracts/src/index.ts'),
        '@broke-agent/x402': path.resolve(rootDir, '../../packages/x402/src/index.ts'),
        '@broke-agent/executor/onchain': path.resolve(
          rootDir,
          '../../packages/executor/src/onchain.ts',
        ),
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
        '@broke-agent/server/admin-wallets': path.resolve(
          rootDir,
          '../../packages/server/src/adminWallets.ts',
        ),
        '@broke-agent/server/types': path.resolve(
          rootDir,
          '../../packages/server/src/types.ts',
        ),
        '@broke-agent/server/http': path.resolve(rootDir, '../../packages/server/src/http.ts'),
        '@broke-agent/server': path.resolve(rootDir, '../../packages/server/src/index.ts'),
        // Subpaths before the package root — otherwise `@broke-agent/db/pg` becomes `index.ts/pg`.
        '@broke-agent/db/pg/testing': path.resolve(
          rootDir,
          '../../packages/db/src/pg/testing.ts',
        ),
        '@broke-agent/db/pg': path.resolve(rootDir, '../../packages/db/src/pg/index.ts'),
        '@broke-agent/db': path.resolve(rootDir, '../../packages/db/src/index.ts'),
      },
      dedupe: ['react', 'react-dom'],
    },
    server: {
      fs: {
        allow: [repoRoot],
      },
    },
    optimizeDeps: {
      include: ['wagmi', 'viem', '@tanstack/react-query'],
    },
  }
})
