import path from "node:path";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

// One .env.local at the repo root is shared by both apps (specs/01-setup.md).
// Next has already loaded (and cached) env files for this app's own folder by now, so force a reload
// for the repo root. Without `forceReload` this call is a no-op and the root .env.local is ignored.
loadEnvConfig(path.resolve(process.cwd(), "../.."), process.env.NODE_ENV !== "production", undefined, true);

const nextConfig: NextConfig = {
  transpilePackages: ["@kiraya/shared"],
};

export default nextConfig;
