import { describe, expect, it } from "vitest";
import { runServiceChecks } from "./health.ts";
import { buildServer } from "./server.ts";

describe("voice server", () => {
  it("GET /health returns ok", async () => {
    const app = await buildServer();
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    await app.close();
  });

  it("/health/services is absent when no checks are given (production)", async () => {
    const app = await buildServer();
    const res = await app.inject({ method: "GET", url: "/health/services" });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it("/health/services reports each service", async () => {
    const app = await buildServer({
      serviceChecks: {
        good: async () => {},
        bad: async () => {
          throw Object.assign(new Error("Unauthorized"), { status: 401 });
        },
      },
    });
    const res = await app.inject({ method: "GET", url: "/health/services" });
    expect(res.json()).toEqual({ good: "ok", bad: "error: HTTP 401" });
    await app.close();
  });
});

describe("runServiceChecks", () => {
  it("times out slow checks", async () => {
    const result = await runServiceChecks({ slow: () => new Promise(() => {}) }, 20);
    expect(result).toEqual({ slow: "error: timeout" });
  });
});
