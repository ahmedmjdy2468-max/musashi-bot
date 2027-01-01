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
  assert.match(m.replies[0], /تفاعل/u);
  assert.match(m.replies[0], /\.ابتسامة @شخص/u);
  assert.match(m.replies[0], /غير رسمي/u);
});

test("gif reactions: unofficial GIF hosts are refused", () => {
  assert.throws(() => resolveReactionGifUrl("https://cdn.otakugifs.xyz/gifs/smile/demo.gif"), /غير رسمي|غير متاح/);
  const src = fs.readFileSync(new URL("../modules/games/reactions.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /api\.otakugifs\.xyz|nekos\.best|cdn\.otakugifs/);
});

test("gif reactions: unofficial GIF fetch is refused without network", async () => {
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    await assert.rejects(() => fetchReactionGifUrl("smile"), /غير رسمي/);
    await assert.rejects(() => gifToMp4Buffer(Buffer.from("gif")), /غير متاح/);
  } finally {
    global.fetch = original;
  }
  assert.equal(called, 0);
});

test("gif reactions: mentioned target gets a text reaction without unofficial GIF", async () => {
  const target = "966500000002@s.whatsapp.net";
  const m = mockM({ mentionedJid: [target] });
  const conn = mockConn();
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    await handler(m, { conn, command: "ابتسامة" });
  } finally {
    global.fetch = original;
  }
  assert.equal(called, 0);
  assert.equal(conn.sent.length, 1, "one text message sent");
  const content = conn.sent[0].content;
  assert.equal(content.gifPlayback, undefined);
  assert.equal(content.video, undefined);
  assert.match(content.text, /ابتسامة/u);
  assert.match(content.text, /غير رسمي/u);
  assert.doesNotMatch(content.text, /https?:\/\//);
  assert.ok(content.mentions.includes(m.sender) && content.mentions.includes(target));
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

test("plugin store: unofficial GIF conversion stays refused and leaves no temp workspace", async () => {
  const before = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith("musashi-react-"));
  await assert.rejects(() => gifToMp4Buffer(Buffer.from("gif")), /غير متاح/);
  const after = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith("musashi-react-"));
  assert.equal(after.length, before.length, "no temp dirs left behind");
});
