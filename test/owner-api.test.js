import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createOwnerApiHandler, OWNER_API_ROUTES, validJid, fetchMediaSafe } from "../lib/ownerApi.js";

const SECRET = "test-owner-secret-123456";
function mockSock() {
  const calls = [];
  return { calls, user: { id: "967700000001:3@s.whatsapp.net", name: "MUSASHI" }, ws: { readyState: 1 },
    async sendMessage(jid, content) { calls.push(["send", jid, Object.keys(content)[0]]); return { key: { id: "MSG1" } }; },
    async onWhatsApp(...n) { return n.map((x) => ({ jid: `${x}@s.whatsapp.net`, exists: x.endsWith("1") })); },
    async readMessages(k) { calls.push(["read", k[0].id]); },
    async sendPresenceUpdate(s, j) { calls.push(["presence", s, j]); },
    async groupFetchAllParticipating() { return { "123-456@g.us": { id: "123-456@g.us", subject: "G", size: 2, announce: false, participants: [] } }; },
    async groupMetadata(jid) { return { id: jid, subject: "G", desc: "d", owner: "967700000001@s.whatsapp.net", participants: [{ id: "967700000002@s.whatsapp.net", admin: "admin" }] }; },
    async groupInviteCode() { return "CODE123"; },
    async groupCreate(subject, parts) { calls.push(["create", subject, parts.length]); return { id: "999@g.us", subject, participants: [] }; },
    async groupParticipantsUpdate(jid, parts, action) { calls.push(["parts", action]); return parts.map((p) => ({ jid: p, status: "200" })); },
    async groupUpdateSubject() {}, async groupUpdateDescription() {}, async groupSettingUpdate() {}, async groupLeave() {},
  };
}
function mockSubs() {
  let bots = [
    { id: "967700000010", phone: "967700000010", name: "sub", connected: true, messages: 5, started: new Date().toISOString() },
    { id: "967700000011", phone: "967700000011", name: "old", connected: false, messages: 0, started: new Date(Date.now() - 72 * 3600000).toISOString() },
  ];
  const started = [], stopped = [], removed = [];
  return { started, stopped, removed, list: () => bots,
    get: (id) => ({ start: async () => started.push(id), cleanup: async () => stopped.push(id) }),
    remove: async (id) => { removed.push(id); bots = bots.filter((b) => b.id !== id); } };
}
async function serve(handler) {
  const server = http.createServer((req, res) => handler(req, res, new URL(req.url, "http://localhost")));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
function make(env = {}) {
  const sock = mockSock(), subs = mockSubs();
  const handler = createOwnerApiHandler({ env: { OWNER_API_ENABLED: "1", OWNER_API_SECRET: SECRET, ...env },
    getSock: () => sock, getSubs: () => subs, audit: () => {},
    fetchMedia: async () => ({ buffer: Buffer.from("x"), mimetype: "image/jpeg" }) });
  return { handler, sock, subs };
}
const H = { "x-owner-api-secret": SECRET, "content-type": "application/json" };

test("owner api: disabled by default and auth required", async () => {
  const off = await serve(createOwnerApiHandler({ env: {}, audit: () => {} }));
  assert.equal((await fetch(`${off.base}/hive/api/all`, { headers: H })).status, 404);
  off.server.close();
  const { handler } = make(); const s = await serve(handler);
  assert.equal((await fetch(`${s.base}/hive/api/all`)).status, 401);
  assert.equal((await fetch(`${s.base}/hive/api/all`, { headers: { "x-owner-api-secret": "wrong-wrong-wrong" } })).status, 401);
  const all = await (await fetch(`${s.base}/hive/api/all`, { headers: H })).json();
  assert.equal(all.count, OWNER_API_ROUTES.length);
  assert.ok(!all.routes.some((r) => r.path.includes("add-bot")), "no pairing route");
  s.server.close();
});
test("owner api: remote forwarded rejected unless allowed", async () => {
  const { handler } = make(); const s = await serve(handler);
  const r = await fetch(`${s.base}/hive/api/user`, { headers: { ...H, "x-forwarded-for": "1.2.3.4" } });
  assert.equal(r.status, 403); s.server.close();
});
test("owner api: user/system/contacts mask numbers", async () => {
  const { handler } = make(); const s = await serve(handler);
  const user = await (await fetch(`${s.base}/hive/api/user`, { headers: H })).json();
  assert.ok(!JSON.stringify(user).includes("967700000001"));
  const contacts = await (await fetch(`${s.base}/hive/api/contacts/check?numbers=967700000001,967700000002`, { headers: H })).json();
  assert.deepEqual(contacts.results.map((r) => r.exists), [true, false]);
  assert.ok(!JSON.stringify(contacts).includes("967700000001"));
  s.server.close();
});
test("owner api: subs existing-only management", async () => {
  const { handler, subs } = make(); const s = await serve(handler);
  const list = await (await fetch(`${s.base}/hive/api/subs/list`, { headers: H })).json();
  assert.equal(list.count, 2); assert.equal(list.max, 60); assert.equal(list.full, false); assert.equal(list.stats.max, 60); assert.ok(!JSON.stringify(list).includes("967700000010"));
  assert.equal((await fetch(`${s.base}/hive/api/subs/status?key=000`, { headers: H })).status, 404);
  assert.equal((await fetch(`${s.base}/hive/api/subs/start`, { method: "POST", headers: H, body: JSON.stringify({ key: "967700000010" }) })).status, 409);
  const started = await (await fetch(`${s.base}/hive/api/subs/start`, { method: "POST", headers: H, body: JSON.stringify({ key: "967700000011" }) })).json();
  assert.equal(started.started, 1);
  const cleared = await (await fetch(`${s.base}/hive/api/subs/clear`, { method: "POST", headers: H, body: JSON.stringify({ hours: 24 }) })).json();
  assert.equal(cleared.removed, 1); assert.equal(cleared.skipped, 1);
  const clearConnected = await (await fetch(`${s.base}/hive/api/subs/clear`, { method: "POST", headers: H, body: JSON.stringify({ key: "967700000010", hours: 0 }) })).json();
  assert.equal(clearConnected.removed, 0); assert.equal(clearConnected.skipped, 1);
  s.server.close();
});
test("owner api: messages + groups with jid validation", async () => {
  const { handler, sock } = make(); const s = await serve(handler);
  const post = (p, body) => fetch(`${s.base}${p}`, { method: "POST", headers: H, body: JSON.stringify(body) });
  assert.equal((await post("/hive/api/messages/send", { jid: "bad", text: "hi" })).status, 400);
  const sent = await (await post("/hive/api/messages/send", { jid: "967700000002@s.whatsapp.net", text: "hi" })).json();
  assert.equal(sent.messageId, "MSG1");
  assert.equal((await (await post("/hive/api/messages/send-image", { jid: "967700000002@s.whatsapp.net", url: "https://example.com/a.jpg" })).json()).success, true);
  assert.equal((await (await post("/hive/api/messages/send-sticker", { jid: "967700000002@s.whatsapp.net", buffer: Buffer.from("webp").toString("base64") })).json()).success, true);
  assert.equal((await (await post("/hive/api/messages/typing", { jid: "967700000002@s.whatsapp.net", duration: 99999 })).json()).duration, 10000);
  const groups = await (await fetch(`${s.base}/hive/api/groups/list`, { headers: H })).json();
  assert.equal(groups.count, 1);
  assert.equal((await fetch(`${s.base}/hive/api/groups/info?jid=967700000002@s.whatsapp.net`, { headers: H })).status, 400);
  const info = await (await fetch(`${s.base}/hive/api/groups/info?jid=123-456@g.us`, { headers: H })).json();
  assert.ok(!JSON.stringify(info).includes("967700000002"));
  const prom = await (await post("/hive/api/groups/participants-promote", { jid: "123-456@g.us", participants: ["967700000002"] })).json();
  assert.equal(prom.result[0].status, "200");
  assert.ok(sock.calls.some((c) => c[0] === "parts" && c[1] === "promote"));
  s.server.close();
});
test("owner api: 503 when socket closed, ssrf guard", async () => {
  const handler = createOwnerApiHandler({ env: { OWNER_API_ENABLED: "1", OWNER_API_SECRET: SECRET },
    getSock: () => null, getSubs: () => null, audit: () => {} });
  const s = await serve(handler);
  assert.equal((await fetch(`${s.base}/hive/api/user`, { headers: H })).status, 503);
  assert.equal((await fetch(`${s.base}/hive/api/subs/list`, { headers: H })).status, 503);
  s.server.close();
  assert.equal(validJid("123@g.us", true), true); assert.equal(validJid("123@s.whatsapp.net", true), false);
  await assert.rejects(() => fetchMediaSafe("http://example.com/a.jpg"), /https/);
  await assert.rejects(() => fetchMediaSafe("https://127.0.0.1/a.jpg"), /غير عام/);
  await assert.rejects(() => fetchMediaSafe("https://10.0.0.5/a.jpg"), /غير عام/);
});
