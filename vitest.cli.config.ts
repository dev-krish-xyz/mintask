import path from "node:path"

import { defineConfig } from "vitest/config"

// CLI tests spawn `node bin/mt.mjs` against a running `next dev` server.
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/cli/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
})
