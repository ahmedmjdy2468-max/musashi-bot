/**
 * 🔱 MUSASHI BOT · modules/stealth/peek.js
 * كشف رسائل العرض لمرة واحدة تلقائياً أو يدوياً (View-Once Revealer) — مستوحى من Al-Jin.
 *
 * الأوامر:
 *   .peek / .كشف               ← بالرد على رسالة عرض لمرة واحدة لفتحها، أو عرض الحالة
 *   .peek auto on|off          ← فتح رسائل العرض لمرة واحدة تلقائياً
 *   .peek dest owner|chat      ← وجهة الإرسال التلقائي
 */
import { inState } from "../../core/paths.js";
import { readJson, writeJsonAtomic } from "../../core/state-io.js";
import { isInstanceOwner } from "../../core/config.js";
import { publicArabicFailure } from "../../core/publicCopy.js";
import { IDENTITY } from "../../core/theme.js";

const STATE_FILE = () => inState("peek.json");

function readState() {
  const raw = readJson(STATE_FILE(), {});
  return {
    auto: raw.auto === true,
    dest: raw.dest === "chat" ? "chat" : "owner",
  };
}

function writeState(st) {
  writeJsonAtomic(STATE_FILE(), st);
}

export function extractViewOnce(msg) {
  if (!msg) return null;
  const m = msg.message || msg;
  const inspect = (node) => {
    if (!node) return null;
    if (node.imageMessage) return { node: node.imageMessage, type: "image" };
    if (node.videoMessage) return { node: node.videoMessage, type: "video" };
    if (node.audioMessage) return { node: node.audioMessage, type: "audio" };
    return null;
  };

  const vo =
    m.viewOnceMessageV2?.message ||
    m.viewOnceMessageV2Extension?.message ||
    m.viewOnceMessage?.message;
  if (vo) return inspect(vo);

  const eph = m.ephemeralMessage?.message;
  if (eph) {
    const ephVo =
      eph.viewOnceMessageV2?.message ||
      eph.viewOnceMessageV2Extension?.message ||
      eph.viewOnceMessage?.message;
    if (ephVo) return inspect(ephVo);
    const direct = inspect(eph);
    if (direct && (direct.node?.viewOnce || eph.viewOnce)) return direct;
  }

  if (m.imageMessage?.viewOnce) return { node: m.imageMessage, type: "image" };
  if (m.videoMessage?.viewOnce) return { node: m.videoMessage, type: "video" };
  if (m.audioMessage?.viewOnce) return { node: m.audioMessage, type: "audio" };
  return null;
}

async function downloadMediaBuffer(vo) {
  const { downloadContentFromMessage } = await import("@whiskeysockets/baileys");
  const stream = await downloadContentFromMessage(vo.node, vo.type);
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks);
}

async function sendRevealed(sock, target, vo, buffer, caption, quoted) {
  const opts = quoted ? { quoted } : {};
  if (vo.type === "image") {
    return sock.sendMessage(target, { image: buffer, caption }, opts);
  }
  if (vo.type === "video") {
    return sock.sendMessage(target, { video: buffer, caption }, opts);
  }
  if (vo.type === "audio") {
    if (caption) await sock.sendMessage(target, { text: caption }, opts);
    return sock.sendMessage(
      target,
      { audio: buffer, mimetype: vo.node.mimetype || "audio/ogg; codecs=opus", ptt: Boolean(vo.node.ptt) },
      opts
    );
  }
}

/**
 * استدعِ هذه الدالة على كل رسالة واردة من sock.ev.on("messages.upsert")
 */
export async function handlePeekMessage(sock, msg, bot) {
  try {
    if (!msg?.message || msg.key?.fromMe) return;
    const chat = msg.key?.remoteJid;
    if (!chat || chat === "status@broadcast") return;

    const st = readState();
    if (!st.auto) return;

    const vo = extractViewOnce(msg);
    if (!vo) return;

    const buffer = await downloadMediaBuffer(vo);
    if (!buffer?.length) return;

    const target =
      st.dest === "chat"
        ? chat
        : global.db?.settings?.ownerJid || bot?.config?.owners?.[0]?.jid || chat;

    const senderNum = String(msg.key.participant || chat).split("@")[0];
    const cap = [
      `👁️ *كشف تلقائي (Peek — عرض لمرة واحدة)*`,
      `👤 المرسل: +${senderNum}`,
      vo.node.caption ? `📝 الوصف: ${vo.node.caption}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    await sendRevealed(sock, target, vo, buffer, cap, st.dest === "chat" ? msg : null);
  } catch {}
}

const handler = async (m, { args = [], conn, bot }) => {
  const sock = conn?.sock || conn;
  const owner = Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }));
  const a0 = String(args[0] || "").toLowerCase();
  const a1 = String(args[1] || "").toLowerCase();

  // إذا كان هناك رد على رسالة عرض لمرة واحدة → افتحها فوراً
  const rawQuoted =
    m?.quoted?.message ||
    m?.msg?.contextInfo?.quotedMessage ||
    m?.message?.extendedTextMessage?.contextInfo?.quotedMessage;

  if (!a0 && rawQuoted) {
    const vo = extractViewOnce(rawQuoted);
    if (vo) {
      try {
        const buffer = await downloadMediaBuffer(vo);
        const cap = vo.node.caption
          ? `👁️ *تم فتح العرض لمرة واحدة*\n📝 ${vo.node.caption}`
          : `👁️ *تم فتح العرض لمرة واحدة*`;
        await sendRevealed(sock, m.chat, vo, buffer, cap, m);
        return;
      } catch (e) {
        return m.reply(`❌ تعذّر تحميل وسائط العرض لمرة واحدة: ${publicArabicFailure(e, "حاول لاحقاً")}`);
      }
    }
  }

  if (!owner) {
    return m.reply("💡 ردّ على صورة أو فيديو أو صوت (عرض لمرة واحدة) بالأمر `.كشف` لفتحه.");
  }

  const st = readState();
  if (!a0) {
    return m.reply(
      [
        `╭─┈─┈─⟞ 👁️ نظام الكشف ⟝─┈─┈─╮`,
        `┃ ⚡ الكشف التلقائي: *${st.auto ? "مفعّل ✅" : "متوقف ❌"}*`,
        `┃ 📬 وجهة الإرسال: *${st.dest === "chat" ? "نفس المحادثة" : "خاص المالك"}*`,
        `┃`,
        `┃ 💡 *الأوامر:*`,
        `┃ • ردّ على رسالة عرض لمرة واحدة بـ \`.كشف\``,
        `┃ • \`.كشف تلقائي تشغيل\` / \`.كشف تلقائي ايقاف\``,
        `┃ • \`.كشف وجهة المالك\` / \`.كشف وجهة المحادثة\``,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        `> *${IDENTITY.signature}*`,
      ].join("\n")
    );
  }

  if (a0 === "auto" || a0 === "تلقائي") {
    if (a1 === "on" || a1 === "تفعيل" || a1 === "تشغيل") {
      st.auto = true;
      writeState(st);
      return m.reply("👁️ تم *تفعيل* الكشف التلقائي لرسائل العرض لمرة واحدة.");
    }
    if (a1 === "off" || a1 === "ايقاف" || a1 === "إيقاف" || a1 === "تعطيل") {
      st.auto = false;
      writeState(st);
      return m.reply("👁️ تم *إيقاف* الكشف التلقائي لرسائل العرض لمرة واحدة.");
    }
    return m.reply("💡 استخدم: `.كشف تلقائي تشغيل` أو `.كشف تلقائي ايقاف`");
  }

  if (a0 === "dest" || a0 === "وجهة") {
    if (a1 === "chat" || a1 === "المحادثة" || a1 === "المحادثه") {
      st.dest = "chat";
      writeState(st);
      return m.reply("📬 سيتم إرسال الوسائط المكشوفة في *نفس المحادثة*.");
    }
    if (a1 === "owner" || a1 === "المالك") {
      st.dest = "owner";
      writeState(st);
      return m.reply("📬 سيتم إرسال الوسائط المكشوفة إلى *خاص المالك*.");
    }
    return m.reply("💡 استخدم: `.كشف وجهة المالك` أو `.كشف وجهة المحادثة`");
  }

  return m.reply("💡 استخدم: `.كشف` (ردّ على عرض لمرة واحدة) أو `.كشف تلقائي تشغيل|ايقاف` أو `.كشف وجهة المالك|المحادثة`");
};

handler.command = ["كشف", "كشف_المرة", "كشف_تلقائي"];
handler.category = "stealth";
handler.usage = ["كشف [تلقائي تشغيل|ايقاف | وجهة المالك|المحادثة]"];
handler.desc = "فتح رسائل العرض لمرة واحدة يدوياً أو تلقائياً";

export default handler;
