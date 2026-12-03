import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

// CLI tests spawn `node bin/mt.mjs` against a running `next dev` server.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/cli/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
})
