// PGlite with pgvector takes a few seconds to start on a busy machine, so database
// tests and their beforeEach hooks get more than vitest's 5s/10s defaults.
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 30_000 } });
