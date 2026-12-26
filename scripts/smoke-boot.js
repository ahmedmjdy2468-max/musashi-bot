/**
 * Isolated smoke boot for CI (GitHub Actions).
 *
 * Proves ONLY that the web layer boots and answers /health on localhost
 * with a temporary UltraDB. It deliberately does NOT import index.js,
 * Baileys/WhatsApp, QR or pairing code, and needs no phone number,
 * no real .env, no session/ and no secrets: any secret-looking env it
 * needs is generated randomly in-process and never printed.
 *
 * Passing an explicit port to startGamesWebServer also prevents the
 * manga/anime child-site supervisors from spawning (see lib/gamesWeb.js).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";

// Never let a real number/session leak into this process.
for (const key of [
  "BOT_PHONE_NUMBER",
  "OWNER_PHONE_NUMBER",
  "CLOUDFLARE_TUNNEL_TOKEN",
]) {
  delete process.env[key];
}
process.env.WEB_SECRET ||= randomBytes(32).toString("hex");
process.env.NODE_ENV ||= "test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-smoke-"));
process.env.BOT_DB_PATH = path.join(tmpDir, "database.json");

let server;
let db;
try {
  const { default: UltraDB } = await import("../core/UltraDB.js");
  db = new UltraDB(process.env.BOT_DB_PATH);
  global.db = db;
  console.log("[smoke] temporary UltraDB created");

  const { startGamesWebServer } = await import("../lib/gamesWeb.js");
  ({ server } = startGamesWebServer({ host: "127.0.0.1", port: 0 }));
  await new Promise((resolve, reject) => {
    if (server.listening) return resolve();
    server.once("listening", resolve);
    server.once("error", reject);
    setTimeout(() => reject(new Error("web server did not start in 15s")), 15_000);
  });
  const { port } = server.address();
  console.log(`[smoke] web server listening on 127.0.0.1:${port}`);

  const res = await fetch(`http://127.0.0.1:${port}/health`, {
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json().catch(() => null);
  console.log(`[smoke] GET /health -> ${res.status} ${JSON.stringify(body)}`);
  if (res.status !== 200 || body?.ok !== true || body?.bot !== "MUSASHI") {
    throw new Error(`unexpected /health response: ${res.status}`);
  }
  console.log("[smoke] OK: isolated web boot + /health (no WhatsApp, no number)");
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  try { db?.close?.(); } catch { /* best effort */ }
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
