/**
 * 🔱 MUSASHI BOT · modules/owner/anti_call.js
 * مضاد المكالمات التلقائي (منقول من ChisatoBOT):
 *   .مضاد_المكالمات              ← عرض الحالة
 *   .مضاد_المكالمات رفض          ← رفض المكالمات تلقائياً مع تنبيه
 *   .مضاد_المكالمات حظر          ← رفض المكالمات + حظر المتصل تلقائياً
 *   .مضاد_المكالمات ايقاف        ← تعطيل مضاد المكالمات
 */
import { inState } from "../../core/paths.js";
import { readJson, writeJsonAtomic } from "../../core/state-io.js";
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { IDENTITY } from "../../core/theme.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const STATE_FILE = () => inState("anticall.json");

export function getAntiCallMode() {
  const raw = readJson(STATE_FILE(), { mode: "reject" });
  return ["reject", "block", "off"].includes(raw.mode) ? raw.mode : "off";
}

export function setAntiCallMode(mode) {
  const safe = ["reject", "block", "off"].includes(mode) ? mode : "off";
  writeJsonAtomic(STATE_FILE(), { mode: safe });
  return safe;
}

/**
 * يُربط بـ sock.ev.on("call") في index.js
 */
export async function handleIncomingCall(sock, events, bot) {
  try {
    const mode = getAntiCallMode();
    if (mode === "off") return;
    const list = Array.isArray(events) ? events : [events];

    for (const call of list) {
      if (!call || call.status !== "offer" || call.isGroup) continue;
      const from = call.from;
      if (!from) continue;

      // استثناء المالك والمطور
      if (isInstanceOwner(from, { bot, conn: sock }) || isDeveloper(from)) continue;

      try {
        if (typeof sock.rejectCall === "function") {
          await sock.rejectCall(call.id, from);
        }
      } catch {}

      if (mode === "block") {
        await sock
          .sendMessage(from, {
            text: `📵 *مضاد المكالمات*\n\nعذراً، لا يستقبل البوت المكالمات الصوتية أو المرئية. تم حظر الرقم تلقائياً.`,
          })
          .catch(() => {});
        try {
          if (typeof sock.updateBlockStatus === "function") {
            await sock.updateBlockStatus(from, "block");
          }
        } catch {}
      } else {
        await sock
          .sendMessage(from, {
            text: `📵 *مضاد المكالمات*\n\nعذراً، البوت لا يستقبل المكالمات! يرجى التواصل عبر الرسائل النصية فقط.`,
          })
          .catch(() => {});
      }
    }
  } catch {}
}

const LABELS = {
  off: "متوقف ❌",
  reject: "رفض تلقائي 📵",
  block: "رفض + حظر تلقائي 🚫",
};

const handler = async (m, { args = [], bot, conn }) => {
  const owner = Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }));
  if (!owner) return m.reply("⛔ هذا الأمر خاص بمالك البوت فقط.");

  const a0 = String(args[0] || "").trim();
  if (!a0) {
    const cur = getAntiCallMode();
    return m.reply(
      [
        `╭─┈─┈─⟞ 📵 مضاد المكالمات ⟝─┈─┈─╮`,
        `┃ ⚙️ الوضع الحالي: *${LABELS[cur]}*`,
        `┃`,
        `┃ 💡 *خيارات التعديل:*`,
        `┃ • \`.مضاد_المكالمات رفض\` — رفض المكالمات تلقائياً`,
        `┃ • \`.مضاد_المكالمات حظر\` — رفض وحظر المتصل`,
        `┃ • \`.مضاد_المكالمات ايقاف\` — إيقاف الحماية`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        `> *${IDENTITY.signature}*`,
      ].join("\n")
    );
  }

  if (a0 === "رفض" || a0 === "تشغيل" || a0 === "تفعيل") {
    setAntiCallMode("reject");
    return m.reply("📵 تم تفعيل *مضاد المكالمات (وضع الرفض التلقائي)*.");
  }
  if (a0 === "حظر" || a0 === "بلوك") {
    setAntiCallMode("block");
    return m.reply("🚫 تم تفعيل *مضاد المكالمات (وضع الرفض والحظر التلقائي)*.");
  }
  if (a0 === "ايقاف" || a0 === "إيقاف" || a0 === "تعطيل") {
    setAntiCallMode("off");
    return m.reply("❌ تم *إيقاف* مضاد المكالمات.");
  }

  return m.reply("💡 استخدم: `.مضاد_المكالمات رفض` أو `حظر` أو `ايقاف`.");
};

handler.command = ["مضاد_المكالمات", "منع_المكالمات"];
handler.category = "owner";
handler.usage = ["مضاد_المكالمات [رفض|حظر|ايقاف]"];
handler.desc = "رفض المكالمات الواردة تلقائياً أو حظر المتصلين لحماية البوت";
handler.owner = true;
handler.noSub = true;

export default withPrimaryGuard(handler, "anti_call");