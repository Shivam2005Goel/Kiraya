import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/*/src/**/*.test.{ts,tsx}", "packages/*/src/**/*.test.ts", "supabase/tests/**/*.test.ts"],
    testTimeout: 30_000, // PGlite boots a full Postgres per test
    environment: "node",
  },
});
