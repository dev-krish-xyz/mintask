import path from "node:path"

import { defineConfig } from "vitest/config"

// Unit and API integration tests. API tests hit the Neon dev branch from
// .env.development.local (loaded by the `test` script), never production.
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "tests/api/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
