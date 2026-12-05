import Fastify, { type FastifyServerOptions } from "fastify";
import formbody from "@fastify/formbody";
import websocket from "@fastify/websocket";
import { runServiceChecks, type ServiceCheck } from "./health.ts";

export interface ServerOptions {
  logger?: FastifyServerOptions["logger"];
  /** Service checks for /health/services. Omit to disable the route (production). */
  serviceChecks?: Record<string, ServiceCheck>;
}

export async function buildServer({ logger = false, serviceChecks }: ServerOptions = {}) {
  const app = Fastify({ logger });

  await app.register(formbody); // Twilio webhooks post form-encoded bodies (phase 5+)
  await app.register(websocket); // Conversation Relay (phase 5)

  app.get("/health", async () => ({ ok: true }));

  if (serviceChecks) {
    app.get("/health/services", async () => runServiceChecks(serviceChecks));
  }

  return app;
}
