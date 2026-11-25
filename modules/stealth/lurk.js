/**
 * 🔱 MUSASHI BOT · modules/stealth/lurk.js
 * مراقب الحالات (Status Watcher) — مستوحى من Al-Jin.
 *
 * الأوامر:
 *   .lurk / .حالات                ← عرض الحالة
 *   .lurk on|off                  ← مشاهدة الحالات تلقائياً
 *   .lurk react on|off            ← التفاعل التلقائي مع الحالات
 *   .lurk download on|off         ← حفظ وإرسال الحالات لخاص المالك
 *   .lurk emoji ❤️|random         ← تغيير إيموجي التفاعل
 */
import { downloadContentFromMessage } from "@whiskeysockets/baileys";
import { inState } from "../../core/paths.js";
import { readJson, writeJsonAtomic } from "../../core/state-io.js";
import { isInstanceOwner } from "../../core/config.js";
import { IDENTITY } from "../../core/theme.js";

const STATE_FILE = () => inState("lurk.json");
const RANDOM_POOL = ["❤️", "🔥", "👍", "😮", "😂", "😍", "🥰", "😎", "🙌", "✨", "💯", "🎉", "⚡", "🌙"];
const seenStatuses = new Set();

function readState() {
  const raw = readJson(STATE_FILE(), {});
  return {
    on: raw.on === true,
    react: raw.react === true,
    download: raw.download === true,
    emoji: raw.emoji || "❤️",
    replyText: typeof raw.replyText === "string" ? raw.replyText : "",
  };
}

function writeState(st) {
  writeJsonAtomic(STATE_FILE(), st);
}

function pickEmoji(st) {
  if (st.emoji === "random") {
    return RANDOM_POOL[Math.floor(Math.random() * RANDOM_POOL.length)];
  }
  return st.emoji || "❤️";
}

/**
 * استدعِ هذه الدالة على كل رسالة واردة من sock.ev.on("messages.upsert")
 */
export async function handleLurkStatus(sock, msg, bot) {
  try {
    if (!msg?.key || msg.key.remoteJid !== "status@broadcast" || msg.key.fromMe) return;
    const id = msg.key.id;
    if (!id || seenStatuses.has(id)) return;

    const st = readState();
    if (!st.on && !st.react && !st.download) return;

    seenStatuses.add(id);
    if (seenStatuses.size > 500) {
      const first = seenStatuses.values().next().value;
      seenStatuses.delete(first);
    }

    const participant = msg.key.participant;
    if (st.on && typeof sock.readMessages === "function") {
      await sock.readMessages([msg.key]).catch(() => {});
    }

    if (st.react && participant) {
      await sock
        .sendMessage(
          "status@broadcast",
          { react: { text: pickEmoji(st), key: msg.key } },
          { statusJidList: [participant] }
        )
        .catch(() => {});
    }

    if (st.replyText && participant) {
      await sock
        .sendMessage(participant, { text: st.replyText }, { quoted: msg })
        .catch(() => {});
    }

    if (st.download) {
      const ownerTarget = global.db?.settings?.ownerJid || bot?.config?.owners?.[0]?.jid;
      if (!ownerTarget) return;
      const m = msg.message || {};
      const senderNum = String(participant || "").split("@")[0];
      const header = `🌒 *حالة جديدة (Lurk)*\n👤 من: +${senderNum}`;

      if (m.imageMessage) {
        const stream = await downloadContentFromMessage(m.imageMessage, "image");
        const chunks = [];
        for await (const c of stream) chunks.push(c);
        await sock.sendMessage(ownerTarget, {
          image: Buffer.concat(chunks),
          caption: m.imageMessage.caption ? `${header}\n📝 ${m.imageMessage.caption}` : header,
        });
      } else if (m.videoMessage) {
        const stream = await downloadContentFromMessage(m.videoMessage, "video");
        const chunks = [];
        for await (const c of stream) chunks.push(c);
        await sock.sendMessage(ownerTarget, {
          video: Buffer.concat(chunks),
          caption: m.videoMessage.caption ? `${header}\n📝 ${m.videoMessage.caption}` : header,
        });
      } else if (m.extendedTextMessage?.text || m.conversation) {
        const txt = m.extendedTextMessage?.text || m.conversation;
        await sock.sendMessage(ownerTarget, { text: `${header}\n\n${txt}` });
      }
    }
  } catch {}
}

const handler = async (m, { args = [], bot, conn }) => {
  const owner = Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }));
  if (!owner) {
    return m.reply("⛔ هذا الأمر خاص بمالك البوت فقط.");
  }

  const st = readState();
  const a0 = String(args[0] || "").toLowerCase();
  const a1 = String(args[1] || "").toLowerCase();

  if (!a0) {
    return m.reply(
      [
        `╭─┈─┈─⟞ 🌒 مراقب الحالات ⟝─┈─┈─╮`,
        `┃ 👀 مشاهدة تلقائية: *${st.on ? "مفعّل ✅" : "متوقف ❌"}*`,
        `┃ ❤️ تفاعل تلقائي: *${st.react ? "مفعّل ✅" : "متوقف ❌"}*`,
        `┃ 📥 حفظ لخاص المالك: *${st.download ? "مفعّل ✅" : "متوقف ❌"}*`,
        `┃ 💬 الرد التلقائي: *${st.replyText ? st.replyText : "متوقف ❌"}*`,
        `┃ 🎭 الإيموجي: *${st.emoji === "random" ? "عشوائي" : st.emoji}*`,
        `┃`,
        `┃ 💡 *الأوامر:*`,
        `┃ • \`.حالات تشغيل\` / \`.حالات ايقاف\``,
        `┃ • \`.حالات تفاعل تشغيل\` / \`.حالات تفاعل ايقاف\``,
        `┃ • \`.حالات حفظ تشغيل\` / \`.حالات حفظ ايقاف\``,
        `┃ • \`.حالات رد <رسالة>\` أو \`.حالات رد ايقاف\``,
        `┃ • \`.حالات ايموجي ❤️\` أو \`.حالات ايموجي عشوائي\``,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        `> *${IDENTITY.signature}*`,
      ].join("\n")
    );
  }

  if (a0 === "on" || a0 === "تفعيل" || a0 === "تشغيل") {
    st.on = true;
    writeState(st);
    return m.reply("🌒 تم *تفعيل* المشاهدة التلقائية للحالات.");
  }
  if (a0 === "off" || a0 === "ايقاف" || a0 === "إيقاف" || a0 === "تعطيل") {
    st.on = false;
    writeState(st);
    return m.reply("🌒 تم *إيقاف* المشاهدة التلقائية للحالات.");
  }
  if (a0 === "react" || a0 === "تفاعل") {
    if (a1 === "on" || a1 === "تفعيل" || a1 === "تشغيل") {
      st.react = true;
      writeState(st);
      return m.reply(`🌒 تم *تفعيل* التفاعل التلقائي مع الحالات (${st.emoji === "random" ? "عشوائي" : st.emoji}).`);
    }
    if (a1 === "off" || a1 === "ايقاف" || a1 === "إيقاف" || a1 === "تعطيل") {
      st.react = false;
      writeState(st);
      return m.reply("🌒 تم *إيقاف* التفاعل التلقائي مع الحالات.");
    }
    return m.reply("💡 استخدم: `.حالات تفاعل تشغيل` أو `.حالات تفاعل ايقاف`");
  }
  if (a0 === "download" || a0 === "حفظ") {
    if (a1 === "on" || a1 === "تفعيل" || a1 === "تشغيل") {
      st.download = true;
      writeState(st);
      return m.reply("🌒 تم *تفعيل* حفظ الحالات وإرسالها لخاص المالك.");
    }
    if (a1 === "off" || a1 === "ايقاف" || a1 === "إيقاف" || a1 === "تعطيل") {
      st.download = false;
      writeState(st);
      return m.reply("🌒 تم *إيقاف* حفظ الحالات التلقائي.");
    }
    return m.reply("💡 استخدم: `.حالات حفظ تشغيل` أو `.حالات حفظ ايقاف`");
  }
  if (a0 === "emoji" || a0 === "ايموجي" || a0 === "إيموجي") {
    const val = String(args[1] || "").trim();
    if (!val) return m.reply("💡 استخدم: `.حالات ايموجي 🔥` أو `.حالات ايموجي عشوائي`");
    st.emoji = val.toLowerCase() === "random" || val === "عشوائي" ? "random" : val;
    writeState(st);
    return m.reply(`🌒 تم ضبط إيموجي التفاعل إلى: *${st.emoji === "random" ? "عشوائي" : st.emoji}*`);
  }

  if (a0 === "رد" || a0 === "reply") {
    const msgTxt = args.slice(1).join(" ").trim();
    if (!msgTxt) return m.reply("💡 استخدم: `.حالات رد ما شاء الله 🔥` أو `.حالات رد ايقاف`");
    if (msgTxt === "ايقاف" || msgTxt === "إيقاف" || msgTxt === "تعطيل" || msgTxt.toLowerCase() === "off") {
      st.replyText = "";
      writeState(st);
      return m.reply("💬 تم *إيقاف* الرد التلقائي على الحالات.");
    }
    st.replyText = msgTxt;
    writeState(st);
    return m.reply(`💬 تم ضبط الرد التلقائي على الحالات إلى:\n*${msgTxt}*`);
  }

  return m.reply("💡 استخدم: `.حالات تشغيل|ايقاف` · `.حالات تفاعل تشغيل|ايقاف` · `.حالات حفظ تشغيل|ايقاف` · `.حالات رد <نص>` · `.حالات ايموجي ❤️|عشوائي`");
};

handler.command = ["حالات", "مراقبة_الحالات"];
handler.category = "stealth";
handler.usage = ["حالات [تشغيل|ايقاف|تفاعل|حفظ|ايموجي]"];
handler.desc = "مشاهدة الحالات والتفاعل معها وحفظها تلقائياً";
handler.owner = true;

export default handler;
