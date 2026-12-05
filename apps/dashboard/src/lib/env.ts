import { dashboardEnvSchema, parseEnv, type DashboardEnv } from "@kiraya/shared";

let cached: DashboardEnv | undefined;

/** Validated dashboard env. Read lazily so `next build` doesn't need real values. */
export function getEnv(): DashboardEnv {
  cached ??= parseEnv(dashboardEnvSchema);
  return cached;
}
