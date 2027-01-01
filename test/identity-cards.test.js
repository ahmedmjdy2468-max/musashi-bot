import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import script from "../modules/group/script.js";
import ownerCard from "../modules/system/owner_card.js";
import idHandler from "../modules/system/id.js";
import channel from "../modules/group/channel.js";
import { IDENTITY, DEVELOPER, OFFICIAL_CHANNEL } from "../core/theme.js";

function fake(sender = "966501234567@s.whatsapp.net") {
  const replies = [];
  const sent = [];
  const m = {
    chat: "cards@g.us",
    sender,
    isGroup: true,
    mentionedJid: [],
    reply: async (t) => { replies.push(String(t)); },
  };
  const conn = {
    sendMessage: async (...args) => { sent.push(args); },
    groupMetadata: async () => ({
      participants: [{ id: sender, phoneNumber: sender }],
    }),
    newsletterMetadata: async () => ({
      id: "120363000000000000@newsletter",
      state: { type: "active" },
      thread_metadata: {
        name: { text: "قناة تجريبية" },
        description: { text: "وصف" },
        subscribers_count: 3,
        verification: "UNVERIFIED",
      },
    }),
  };
  return { m, conn, replies, sent };
}

function visibleText(replies, sent) {
  return [
    ...replies,
    ...sent.map((args) => String(args[1]?.text || args[1]?.caption || "")),
  ].join("\n");
}

function assertHidden(out) {
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /wa\.me/);
  assert.doesNotMatch(out, /\+\d{8,}/);
  assert.doesNotMatch(out, /966501234567/);
  if (IDENTITY.botPhone) assert.doesNotMatch(out, new RegExp(String(IDENTITY.botPhone)));
  if (DEVELOPER.phone) assert.doesNotMatch(out, new RegExp(String(DEVELOPER.phone)));
  assert.doesNotMatch(out, /whatsapp\.com\/channel/);
}

test("سكريبت لا يطبع رقماً أو رابطاً", async () => {
  const { m, conn, replies, sent } = fake();
  await script(m, { conn, bot: {}, command: "سكريبت" });
  const out = visibleText(replies, sent);
  assert.match(out, /اسم البوت|سورس|MUSASHI|موساشي/);
  assert.match(out, /الزر الأخضر|زر CTA/);
  assertHidden(out);
});

test("المطور لا يرسل بطاقة رقم ولا يطبع رابط القناة", async () => {
  const { m, conn, replies, sent } = fake();
  await ownerCard(m, { conn, bot: {}, command: "المطور" });
  const out = visibleText(replies, sent);
  const payload = JSON.stringify(sent);
  assert.match(out, /المطور|هوية/);
  assert.match(out, /الزر الأخضر|زر CTA/);
  assert.doesNotMatch(payload, /BEGIN:VCARD/);
  assertHidden(out);
});

test("ايدي لا يطبع الرقم أو المعرّف", async () => {
  const { m, conn, replies, sent } = fake();
  await idHandler(m, { conn });
  const out = visibleText(replies, sent);
  assert.match(out, /هوية العضو|لا يُطبعان/);
  assert.doesNotMatch(out, /966501234567/);
  assert.doesNotMatch(out, /@s\.whatsapp\.net/);
  assert.doesNotMatch(out, /"jid"/);
});

test("قناة بلا إدخال تفتح القناة الرسمية بلا رابط خام", async () => {
  const { m, conn, replies, sent } = fake();
  await channel(m, { conn, command: "قناة", text: "" });
  const out = visibleText(replies, sent);
  assert.match(out, /القناة الرسمية/);
  assert.match(out, /الزر الأخضر|زر CTA/);
  assertHidden(out);
});

test("قناة بكود تعرض المعلومات بلا معرّف أو رابط", async () => {
  const { m, conn, replies, sent } = fake();
  await channel(m, { conn, command: "قناة", text: "INVITECODE" });
  const out = visibleText(replies, sent);
  assert.match(out, /قناة تجريبية|معلومات القناة/);
  assert.doesNotMatch(out, /120363000000000000/);
  assert.doesNotMatch(out, /https?:\/\//);
});

test("حقوق الملصق وسياق الرد بلا رقم مطور", () => {
  const theme = readFileSync(new URL("../core/theme.js", import.meta.url), "utf8");
  const index = readFileSync(new URL("../index.js", import.meta.url), "utf8");
  assert.match(theme, /Developed by \$\{DEVELOPER\.name\}`/);
  assert.doesNotMatch(theme, /Developed by \$\{DEVELOPER\.name\} \(\$\{DEVELOPER\.formattedPhone\}\)/);
  assert.match(index, /author: DEVELOPER\.name/);
  assert.doesNotMatch(index, /author: `\$\{DEVELOPER\.name\} \(\$\{DEVELOPER\.formattedPhone\}\)`/);
  assert.doesNotMatch(OFFICIAL_CHANNEL.inviteUrl, /^$/);
});
