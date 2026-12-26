/**
 * Isolated smoke boot test: runs scripts/smoke-boot.js in a child process.
 * No WhatsApp/QR/pairing, no phone number, no real .env/session/secrets —
 * the child boots only the web layer with a temporary UltraDB and checks
 * GET /health on 127.0.0.1. This is how the existing CI workflow
 * (.github/workflows/check.yml, which the GitHub App cannot edit) runs
 * the smoke boot: via npm test -> scripts/run-tests.js.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.dirname(fileURLToPath(new URL("../package.json", import.meta.url)));

test("smoke: isolated web boot answers /health without WhatsApp or a number", () => {
  const env = { ...process.env, NODE_ENV: "test" };
  delete env.BOT_PHONE_NUMBER;
  delete env.OWNER_PHONE_NUMBER;
  delete env.CLOUDFLARE_TUNNEL_TOKEN;
  const res = spawnSync(process.execPath, ["scripts/smoke-boot.js"], {
    cwd: ROOT,
    env,
    encoding: "utf8",
    timeout: 60_000,
  });
  assert.equal(
    res.status,
    0,
    `smoke-boot exited ${res.status}\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`,
  );
  assert.match(res.stdout, /GET \/health -> 200/);
  assert.match(res.stdout, /\[smoke\] OK/);
});
