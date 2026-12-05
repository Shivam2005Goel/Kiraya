// Opens the ngrok static domain to the local voice server (specs/01-setup.md).
// Run with: npm run tunnel
import ngrok from "@ngrok/ngrok";

const port = Number(process.env.PORT ?? 8080);
const missing = ["NGROK_AUTHTOKEN", "NGROK_DOMAIN"].filter((name) => !process.env[name]?.trim());
if (missing.length > 0) {
  console.error(`[tunnel] Missing env vars: ${missing.join(", ")}. Add them to .env.local at the repo root.`);
  process.exit(1);
}

const listener = await ngrok.forward({
  addr: port,
  authtoken_from_env: true,
  domain: process.env.NGROK_DOMAIN.trim(),
});

console.log(`[tunnel] ${listener.url()} -> http://localhost:${port}`);
console.log(`[tunnel] Check: ${listener.url()}/health   (Ctrl+C to stop)`);

process.stdin.resume(); // keep the process (and tunnel) alive
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    await ngrok.disconnect();
    process.exit(0);
  });
}
