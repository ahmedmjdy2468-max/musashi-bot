/**
 * 🔱 MUSASHI BOT · test/message-templates.test.js
 * اختبارات الرسائل القابلة للتخصيص + إصلاح ترحيب أول دخول + روابط الجروبات بدون قوانين:
 * - تعيين/مسح/عرض رسائل النظام (صاحب البوت فقط).
 * - welcomeRegisteredMembersInGroup يرحّب بأول دخول دون "عاد عضو مسجّل" ويعرض النص المخصص.
 * - sendGroupInviteWithRules: داخل الجروبات رابط فقط، وفي الخاص قوانين + رابط.
 * - انضمام (الاسم الجديد لاستماره) يرسل استمارة طلب لقب.
 */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import clansHandler from "../modules/group/clans.js";
import templatesHandler from "../modules/admin/message-templates.js";
import { welcomeRegisteredMembersInGroup } from "../core/reception.js";
import { sendGroupInviteWithRules, setGroupInviteLink, addGroupRule, clearRulesRuntimeState } from "../core/rules.js";
import { setTemplate, clearTemplate, isTemplateCustomized, getTemplateText, MESSAGE_TEMPLATE_KEYS } from "../core/messageTemplates.js";

const CHAT = "120363055500000001@g.us";
const TARGET = "120363055500000002@g.us";
const MEMBER = "966501110000012@s.whatsapp.net";
const ADMIN = "966501110000011@s.whatsapp.net";
const LINK = "https://chat.whatsapp.com/MusashiTemplateLink001";

function lastSentText(conn) {
  const entry = conn.sent.at(-1);
  return String(entry?.payload?.text || "");
}

function makeConn() {
  const sent = [];
  return {
    sent,
    async sendMessage(chat, payload) {
      sent.push({ chat, payload });
      return { key: { id: `tpl-${sent.length}` } };
    },
    async groupMetadata(chat) {
      return { subject: chat === CHAT ? "جروب الموساشي" : "جروب الهدف" };
    },
  };
}

beforeEach(() => {
  clearRulesRuntimeState();
  global.db = {
    users: {},
    groups: {
      [CHAT]: { features: { reception: true } },
      [TARGET]: { features: { rules: true, rules_with_invite: true } },
    },
    settings: {},
    clans: {},
    touch: () => {},
    flushSync: () => {},
  };
});

test("الرسائل: الرد لغير المالك مرفوض والمالك يعيّن ويمسح ويعاين", async () => {
  const conn = makeConn();
  const replies = [];
  const make = (isOwner) => ({
    isOwner,
    chat: CHAT,
    sender: isOwner ? ADMIN : MEMBER,
    async reply(text) { replies.push(String(text)); },
  });

  await templatesHandler(make(false), { conn, bot: null, command: "الرسائل", text: "", args: [] });
  assert.match(replies.at(-1), /صاحب البوت فقط/u);

  await templatesHandler(make(true), { conn, bot: null, command: "تعيين_رسالة", text: "private_acceptance مرحباً {nickname} رابطك {link} وقوانينك:\n{rules}", args: [] });
  assert.match(lastSentText(conn), /تم تعيين الرسالة/u);
  assert.equal(isTemplateCustomized(null, "private_acceptance"), true);
  const rendered = getTemplateText(null, "private_acceptance", { nickname: "Zoro", link: LINK, rules: "1. احترام", welcome: "أهلاً" });
  assert.match(rendered, /مرحباً Zoro رابطك/);
  assert.match(rendered, new RegExp(LINK.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(rendered, /1\. احترام/u);

  await templatesHandler(make(true), { conn, bot: null, command: "عرض_رسالة", text: "private_acceptance", args: ["private_acceptance"] });
  assert.match(lastSentText(conn), /مرحباً\s+رابطك\s+وقوانينك:/u);

  await templatesHandler(make(true), { conn, bot: null, command: "مسح_رسالة", text: "private_acceptance", args: ["private_acceptance"] });
  assert.equal(isTemplateCustomized(null, "private_acceptance"), false);

  await templatesHandler(make(true), { conn, bot: null, command: "تعيين_رسالة", text: "مفتاح_وهمي نص", args: [] });
  assert.match(replies.at(-1), /غير معروف/u);

  const list = make(true);
  await templatesHandler(list, { conn, bot: null, command: "الرسائل", text: "", args: [] });
  for (const key of MESSAGE_TEMPLATE_KEYS) {
    assert.ok(lastSentText(conn).includes(key), `expected key ${key} in الرسائل list`);
  }
});

test("الترحيب بأول دخول: لا يوجد عاد عضو مسجّل ويستخدم النص المخصص", async () => {
  const conn = makeConn();
  global.db.groups[CHAT].receptionMembers = { [MEMBER]: { userJid: MEMBER, nickname: "Naruto", registeredAt: Date.now() } };

  setTemplate(null, "welcome_registered_group", "🌙 يا {nickname} نورت {group} 🎉");
  await welcomeRegisteredMembersInGroup({ sock: conn, bot: null }, { chat: CHAT, participants: [MEMBER] });

  const welcome = conn.sent.find((entry) => entry.chat === CHAT);
  assert.ok(welcome, "expected welcome message sent to the group");
  assert.doesNotMatch(String(welcome.payload.text), /عاد عضو/u);
  assert.match(String(welcome.payload.text), /يا Naruto نورت جروب الموساشي/u);
  assert.deepEqual(welcome.payload.mentions, [MEMBER]);
  assert.ok(global.db.groups[CHAT].receptionMembers[MEMBER].welcomedAt, "welcomedAt should be set");

  clearTemplate(null, "welcome_registered_group");
  const conn2 = makeConn();
  global.db.groups[CHAT].receptionMembers = { [MEMBER]: { userJid: MEMBER, nickname: "Naruto", registeredAt: Date.now() } };
  await welcomeRegisteredMembersInGroup({ sock: conn2, bot: null }, { chat: CHAT, participants: [MEMBER] });
  const defWelcome = conn2.sent.find((entry) => entry.chat === CHAT);
  assert.ok(defWelcome, "expected default welcome message");
  assert.doesNotMatch(String(defWelcome.payload.text), /عاد عضو/u);
  assert.match(String(defWelcome.payload.text), /Naruto/u);
});

test("روابط الدعوة: في الجروب رابط فقط وفي الخاص قوانين + رابط", async () => {
  const conn = makeConn();
  assert.equal(addGroupRule(TARGET, "قانون أول: احترام الجميع", { scope: null }).ok, true);
  assert.equal(addGroupRule(TARGET, "قانون ثاني: ممنوع السب", { scope: null }).ok, true);
  assert.equal(setGroupInviteLink(TARGET, LINK, { scope: null }).ok, true);

  const groupRes = await sendGroupInviteWithRules({
    conn,
    bot: null,
    recipientChat: CHAT,
    targetGroupJid: TARGET,
    inviteLink: LINK,
    dedupKey: "tpl-group-1",
  });
  assert.equal(groupRes.ok, true);
  assert.equal(groupRes.rulesAttached, false);
  assert.match(groupRes.text, new RegExp(LINK.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(groupRes.text, /قانون أول/u);

  const dmRes = await sendGroupInviteWithRules({
    conn,
    bot: null,
    recipientChat: MEMBER,
    targetGroupJid: TARGET,
    inviteLink: LINK,
    dedupKey: "tpl-dm-1",
  });
  assert.equal(dmRes.ok, true);
  assert.equal(dmRes.rulesAttached, true);
  assert.match(dmRes.text, /قانون أول/u);
  assert.match(dmRes.text, /قانون ثاني/u);
  assert.match(dmRes.text, new RegExp(LINK.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  setTemplate(null, "group_invite", "🔗 انضم لـ {group} من هنا: {link}");
  clearRulesRuntimeState();
  const customRes = await sendGroupInviteWithRules({
    conn,
    bot: null,
    recipientChat: CHAT,
    targetGroupJid: TARGET,
    inviteLink: LINK,
    dedupKey: "tpl-group-2",
  });
  assert.equal(customRes.ok, true);
  assert.match(customRes.text, /انضم لـ جروب الهدف/u);
  assert.doesNotMatch(customRes.text, /قانون أول/u);
  clearTemplate(null, "group_invite");
});

test("انضمام (الاسم الجديد) يرسل استمارة طلب لقب كاستماره", async () => {
  const conn = makeConn();
  const originalFetch = global.fetch;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("graphql.anilist.co")) {
      const request = JSON.parse(options.body || "{}");
      const search = request.variables?.search || "Unknown Character";
      return {
        ok: true,
        async json() {
          return {
            data: {
              Character: {
                id: 90,
                name: { full: search, first: search, last: "", native: "", alternative: [], alternativeSpoiler: [] },
                media: { edges: [{ node: { type: "ANIME", title: { romaji: "Testing Anime", english: "Testing Anime", native: "" } } }] },
              },
            },
          };
        },
      };
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
  try {
    await clansHandler(
      { isGroup: true, isAdmin: false, isOwner: false, chat: CHAT, sender: MEMBER, async reply() {} },
      { conn, bot: null, command: "انضمام", text: "Leorio Paradinight" }
    );
    const requests = global.db.groups[CHAT].nicknameRequests || {};
    assert.equal(requests[MEMBER]?.nickname, "Leorio Paradinight");
    assert.equal(requests[MEMBER]?.status, "pending");

    await clansHandler(
      { isGroup: true, isAdmin: true, isOwner: true, chat: CHAT, sender: ADMIN, async reply() {} },
      { conn, bot: null, command: "طلبات_لقب", text: "" }
    );
    assert.ok(conn.sent.some((entry) => String(entry.payload?.text || "").includes("Leorio Paradinight")), "طلبات_لقب should list the pending nickname");
  } finally {
    global.fetch = originalFetch;
  }
});
