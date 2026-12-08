import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The dashboard's tsconfig uses `jsx: preserve` (Next compiles JSX); tests compile it here.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: [{ find: /^@\//, replacement: fileURLToPath(new URL("./apps/dashboard/src/", import.meta.url)) }],
  },
  test: {
    include: ["apps/*/src/**/*.test.{ts,tsx}", "packages/*/src/**/*.test.ts", "supabase/tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000, // PGlite boots a full Postgres per test file
    hookTimeout: 30_000, // ...and the first beforeEach runs the migrations
  },
});
