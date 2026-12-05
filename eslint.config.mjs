import js from "@eslint/js";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import tseslint from "typescript-eslint";

const dashboardFiles = ["apps/dashboard/**/*.{js,jsx,mjs,ts,tsx}"];

export default tseslint.config(
  {
    ignores: ["**/node_modules/**", "**/.next/**", "**/dist/**", "**/next-env.d.ts", "**/coverage/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,

  // Next.js rules apply only to the dashboard.
  ...nextCoreWebVitals.map((config) => ({ ...config, files: dashboardFiles })),
  {
    files: dashboardFiles,
    settings: { next: { rootDir: "apps/dashboard/" } },
  },

  // Node scripts and config files.
  {
    files: ["scripts/**/*.mjs", "**/*.config.{mjs,ts}"],
    languageOptions: { globals: { process: "readonly", console: "readonly" } },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
);
