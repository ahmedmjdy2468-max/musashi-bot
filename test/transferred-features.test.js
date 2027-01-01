/**
 * 🔱 MUSASHI BOT · test/transferred-features.test.js
 * اختبارات الميزات المنقولة من Reze-Ai:
 * 1) رياكات GIF الموسّعة (api.otakugifs.xyz) المدموجة في modules/games/reactions.js
 * 2) تعزيز إدارة الملفات الحية (modules/owner/control_plugins.js) بفحص الصياغة والسجل الأمني
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";

import handler, {
  REACTIONS_MAP,
  reactionKeyFor,
  fetchReactionGifUrl,
  resolveReactionGifUrl,
  gifToMp4Buffer,
} from "../modules/games/reactions.js";
import pluginHandler from "../modules/owner/control_plugins.js";
import { DEVELOPER } from "../core/theme.js";

const FFMPEG = `${process.cwd()}/node_modules/ffmpeg-static/ffmpeg`;
const DYNAMIC_DIR = path.join(process.cwd(), "modules", "dynamic");

function mockM(overrides = {}) {
  const replies = [];
  const reacts = [];
  return {
    chat: "x@s.whatsapp.net",
    sender: "966500000001@s.whatsapp.net",
    reply: async (t) => {
      replies.push(String(t));
      return { key: { id: "r" } };
    },
    react: async (e) => {
      reacts.push(e);
    },
    mentionsJid: undefined,
    quoted: undefined,
    replies,
    reacts,
    ...overrides,
  };
}

function mockConn() {
  const conn = {
    sent: [],
    async sendMessage(jid, content, opts) {
      conn.sent.push({ jid, content, opts });
      return { key: { id: "s" + conn.sent.length } };
    },
  };
  return conn;
}

/* ══════════ رياكات GIF المنقولة من Reze-Ai ══════════ */

test("gif reactions: merged registration — legacy 7 + otakugifs 58 without internal duplicates", () => {
  assert.equal(handler.category, "games");
  const cmds = handler.command;
  assert.equal(cmds.length, new Set(cmds).size, "no duplicate command names");
  for (const legacy of ["باكا", "ابكي", "ارقص", "مصافحه", "حضن", "ضحك", "صفع"]) {
    assert.ok(cmds.includes(legacy), `legacy command .${legacy} preserved`);
  }
  assert.equal(REACTIONS_MAP["عبووس"], "pout");
  assert.equal(REACTIONS_MAP["تثاؤب"], "yawn");
  assert.deepEqual(REACTIONS_MAP["خجل"], ["blush", "shy"]);
  assert.ok(cmds.length >= 60, `expected 60+ commands, got ${cmds.length}`);
  assert.equal(handler.usage.length, cmds.length);
});

test("gif reactions: reactionKeyFor returns a valid otakugifs key and null for unknown", () => {
  const allKeys = new Set(
    Object.values(REACTIONS_MAP).flatMap((v) => (Array.isArray(v) ? v : [v]))
  );
  for (const cmd of Object.keys(REACTIONS_MAP)) {
    const key = reactionKeyFor(cmd);
    assert.ok(allKeys.has(key), `key for .${cmd} must be a known otakugifs reaction`);
  }
  assert.equal(reactionKeyFor("غير_موجود"), null);
});

test("gif reactions: without mention or quote → usage message, no media sent", async () => {
  const m = mockM();
  const conn = mockConn();
  await handler(m, { conn, command: "ابتسامة" });
  assert.equal(conn.sent.length, 0, "no media without target");
  assert.match(m.replies[0], /رياكة GIF/u);
  assert.match(m.replies[0], /\.ابتسامة @شخص/u);
});

test("gif reactions: CDN host with mismatched certificate is rewritten to the matching HTTPS host", () => {
  assert.equal(
    resolveReactionGifUrl("https://cdn.otakugifs.xyz/gifs/smile/demo.gif"),
    "https://otakugifs.b-cdn.net/gifs/smile/demo.gif",
  );
  assert.equal(
    resolveReactionGifUrl("https://otakugifs.b-cdn.net/gifs/wave/demo.gif"),
    "https://otakugifs.b-cdn.net/gifs/wave/demo.gif",
  );
  assert.throws(() => resolveReactionGifUrl("http://cdn.otakugifs.xyz/gifs/smile/demo.gif"), /غير آمن/);
  assert.throws(() => resolveReactionGifUrl("https://evil.example/gifs/smile/demo.gif"), /غير مسموح/);
});

test("gif reactions: live end-to-end — fetch real GIF, convert with ffmpeg, send gifPlayback video with mentions", { timeout: 120000 , skip: process.env.CI ? 'live network test — skipped in CI' : false}, async () => {
  const url = await fetchReactionGifUrl("smile");
  assert.match(url, /^https:\/\/otakugifs\.b-cdn\.net\//u);

  const gifRes = await fetch(url);
  assert.equal(gifRes.ok, true);
  const mp4 = await gifToMp4Buffer(Buffer.from(await gifRes.arrayBuffer()));
  assert.ok(mp4.length > 1000, "converted mp4 must not be empty");
  assert.equal(mp4.slice(4, 8).toString("ascii"), "ftyp", "output must be a real MP4");

  const target = "966500000002@s.whatsapp.net";
  const m = mockM({ mentionedJid: [target] });
  const conn = mockConn();
  await handler(m, { conn, command: "ابتسامة" });

  assert.equal(conn.sent.length, 1, "one media message sent");
  const content = conn.sent[0].content;
  assert.equal(content.gifPlayback, true, "must play as GIF");
  assert.equal(content.mimetype, "video/mp4");
  assert.ok(Buffer.isBuffer(content.video), "video must be a Buffer (converted mp4)");
  assert.ok(content.mentions.includes(m.sender) && content.mentions.includes(target));
  assert.match(content.caption, /ابتسامة/u);
  assert.deepEqual(m.reacts, ["⏳", "✅"]);
});

/* ══════════ إدارة الملفات الحية (control_plugins المعزّزة) ══════════ */

function cleanDynamic() {
  fs.rmSync(DYNAMIC_DIR, { recursive: true, force: true });
}

function pluginM({ sender = DEVELOPER.jid, text = "", quotedText = null } = {}) {
  const m = mockM({ sender });
  m.text = text;
  if (quotedText !== null) m.quoted = { text: quotedText };
  return m;
}

test("plugin store: adds a valid plugin file (syntax checked) into modules/dynamic", { timeout: 30000 }, async () => {
  cleanDynamic();
  global.db = { securityLogs: [], touch() {} };
  const m = pluginM({
    text: "اضافه_ملف dynamic/hi_test.js",
    quotedText: "export default { ping: 'pong' };",
  });
  const conn = mockConn();
  await pluginHandler(m, { conn, bot: { config: { commandsPath: "./modules" } }, command: "اضافه_ملف" });

  const target = path.join(DYNAMIC_DIR, "hi_test.js");
  assert.equal(fs.existsSync(target), true, "file must be written after node --check pass");
  assert.match(m.replies[0], /تم الرفع/u);
  assert.match(m.replies[0], /أعد تشغيل البوت/u);
  const evt = global.db.securityLogs.find((e) => e.type === "plugin_added");
  assert.ok(evt, "security event plugin_added recorded");
  cleanDynamic();
});

test("plugin store: rejects broken code — no file, no tmp leftovers, security event", { timeout: 30000 }, async () => {
  cleanDynamic();
  global.db = { securityLogs: [], touch() {} };
  const m = pluginM({
    text: "اضافه_ملف dynamic/broken_test.js",
    quotedText: "export default { broken: ;; };",
  });
  const conn = mockConn();
  await pluginHandler(m, { conn, bot: { config: { commandsPath: "./modules" } }, command: "اضافه_ملف" });

  assert.equal(fs.existsSync(path.join(DYNAMIC_DIR, "broken_test.js")), false);
  assert.equal(fs.existsSync(path.join(DYNAMIC_DIR, "broken_test.js.tmp")), false);
  assert.match(m.replies[0], /خطأ صياغة/u);
  assert.ok(global.db.securityLogs.find((e) => e.type === "plugin_rejected"));
  cleanDynamic();
});

test("plugin store: blocks path traversal and non-js names", { timeout: 30000 }, async () => {
  cleanDynamic();
  global.db = { securityLogs: [], touch() {} };
  for (const evil of ["../evil.js", "x.txt", "a/b/../c.js"]) {
    const m = pluginM({
      text: `اضافه_ملف ${evil}`,
      quotedText: "export default 1;",
    });
    const conn = mockConn();
    await pluginHandler(m, { conn, bot: { config: { commandsPath: "./modules" } }, command: "اضافه_ملف" });
    assert.match(m.replies[0], /غير صالح/u, `${evil} must be rejected`);
    assert.equal(fs.existsSync(path.join(process.cwd(), "modules", evil)), false);
  }
  cleanDynamic();
});

test("plugin store: deletes an existing dynamic file", { timeout: 30000 }, async () => {
  cleanDynamic();
  fs.mkdirSync(DYNAMIC_DIR, { recursive: true });
  const target = path.join(DYNAMIC_DIR, "bye_test.js");
  fs.writeFileSync(target, "export default 1;");
  global.db = { securityLogs: [], touch() {} };

  const m = pluginM({ text: "حذف_ملف dynamic/bye_test.js" });
  const conn = mockConn();
  await pluginHandler(m, { conn, bot: { config: { commandsPath: "./modules" } }, command: "حذف_ملف" });

  assert.equal(fs.existsSync(target), false);
  assert.match(m.replies[0], /تم الحذف/u);
  assert.ok(global.db.securityLogs.find((e) => e.type === "plugin_deleted"));
  cleanDynamic();
});

test("plugin store: non-developer is denied and recorded in the security log", { timeout: 30000 }, async () => {
  cleanDynamic();
  global.db = { securityLogs: [], touch() {} };
  const m = pluginM({
    sender: "966599999999@s.whatsapp.net",
    text: "اضافه_ملف dynamic/hack.js",
    quotedText: "export default 1;",
  });
  const conn = mockConn();
  await pluginHandler(m, { conn, bot: { config: { commandsPath: "./modules" } }, command: "اضافه_ملف" });

  assert.match(m.replies[0], /للمطور الأصلي فقط/u);
  assert.equal(fs.existsSync(path.join(DYNAMIC_DIR, "hack.js")), false);
  assert.ok(global.db.securityLogs.find((e) => e.type === "system_command_denied"));
  cleanDynamic();
});

test("plugin store: ffmpeg helper keeps tmp workspace clean", { timeout: 60000 , skip: process.env.CI ? 'live network test — skipped in CI' : false}, async () => {
  const url = await fetchReactionGifUrl("wave");
  const gifRes = await fetch(url);
  const before = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith("musashi-react-"));
  await gifToMp4Buffer(Buffer.from(await gifRes.arrayBuffer()));
  const after = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith("musashi-react-"));
  assert.equal(after.length, before.length, "no temp dirs left behind");
});
