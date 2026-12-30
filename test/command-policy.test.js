import test from "node:test";
import assert from "node:assert/strict";
import { matchesChat, isChatAllowed, runWithTimeoutRetry, wrapCommand, installCommandPolicy }
  from "../core/commandPolicy.js";

test("allowed/denied: jid, bare number, suffix; allowed first", () => {
  assert.equal(matchesChat("123@g.us", "123@g.us"), true);
  assert.equal(matchesChat("967700000002", "967700000002:4@s.whatsapp.net"), true);
  assert.equal(matchesChat("@g.us", "999@g.us"), true);
  assert.equal(matchesChat("@g.us", "967700000002@s.whatsapp.net"), false);
  assert.equal(isChatAllowed({}, "1@g.us"), true);
  assert.equal(isChatAllowed({ allowed: ["@g.us"] }, "1@s.whatsapp.net"), false);
  assert.equal(isChatAllowed({ allowed: "@g.us", denied: ["5@g.us"] }, "5@g.us"), false);
  assert.equal(isChatAllowed({ denied: "967700000002" }, "967700000002@lid"), false);
});

test("timeout caps attempt, retry re-runs, last error thrown", async () => {
  let calls = 0;
  const value = await runWithTimeoutRetry(async () => {
    calls++;
    if (calls < 3) throw new Error("flaky");
    return "ok";
  }, { timeoutMs: 1000, retry: 2 });
  assert.equal(value, "ok"); assert.equal(calls, 3);
  await assert.rejects(
    () => runWithTimeoutRetry(() => new Promise(() => {}), { timeoutMs: 10, retry: 1 }),
    (e) => e.code === "COMMAND_TIMEOUT");
});

test("wrapCommand: denied chat silent false, allowed runs, no double wrap", async () => {
  let ran = 0;
  const cmd = wrapCommand({ command: "x", denied: ["@g.us"],
    async execute() { ran++; return true; } });
  assert.equal(await cmd.execute({ chat: "1@g.us" }), false);
  assert.equal(await cmd.execute({ chat: "967700000002@s.whatsapp.net" }), true);
  assert.equal(ran, 1);
  const before = cmd.execute;
  wrapCommand(cmd); assert.equal(cmd.execute, before);
});

test("installCommandPolicy wraps existing and future registrations", async () => {
  const registered = [];
  const existing = { command: "old", allowed: ["@g.us"], async execute() { return "old"; } };
  const system = { registry: { register: (c) => registered.push(c) }, getAll: () => [existing] };
  assert.equal(installCommandPolicy(system), true);
  assert.equal(await existing.execute({ chat: "1@s.whatsapp.net" }), false);
  system.registry.register({ command: "new", retry: 1,
    execute: (() => { let n = 0; return async () => { if (++n < 2) throw new Error("x"); return "new"; }; })() });
  assert.equal(await registered[0].execute({ chat: "1@g.us" }), "new");
  assert.equal(installCommandPolicy(system), true);
});
