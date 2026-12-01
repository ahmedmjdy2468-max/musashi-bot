/**
 * 🔱 MUSASHI BOT · modules/stealth/ghost.js
 * مكافحة حذف وتعديل الرسائل (Anti-Delete & Anti-Edit) — مستوحى من Al-Jin.
 *
 * الأوامر:
 *   .ghost / .شبح               ← عرض الحالة
 *   .ghost on|off               ← تفعيل / إيقاف كشف الحذف
 *   .ghost edit on|off          ← تفعيل / إيقاف كشف التعديل
 *   .ghost dest owner|chat      ← وجهة الإرسال (خاص المالك أو نفس المحادثة)
 */
import fs from "node:fs";
import { downloadContentFromMessage, proto } from "@whiskeysockets/baileys";
import { inState, vaultMediaName, dropFromVault } from "../../core/paths.js";
import { readJson, writeJsonAtomic } from "../../core/state-io.js";
import { isInstanceOwner } from "../../core/config.js";
import { IDENTITY } from "../../core/theme.js";

const STATE_FILE = () => inState("ghost.json");
const LEDGER_FILE = () => inState("ghost-ledger.json");

const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
const LEDGER_MAX = 400;
const MEDIA_QUEUE_MAX = 20;
const MEMORY_TTL_MS = 24 * 60 * 60 * 1000;

const TYPE_REVOKE = proto?.Message?.ProtocolMessage?.Type?.REVOKE ?? 0;
const TYPE_MESSAGE_EDIT = proto?.Message?.ProtocolMessage?.Type?.MESSAGE_EDIT ?? 14;

const ledger = new Map();
const mediaQueue = [];
let saveTimer = null;

function readState() {
  const raw = readJson(STATE_FILE(), {});
  return {
    on: raw.on === true,
    edit: raw.edit === true,
    dest: raw.dest === "chat" ? "chat" : "owner",
  };
}

function writeState(st) {
  writeJsonAtomic(STATE_FILE(), st);
}

function loadLedger() {
  const raw = readJson(LEDGER_FILE(), {});
  const cutoff = Date.now() - MEMORY_TTL_MS;
  for (const [id, rec] of Object.entries(raw)) {
    if (rec && rec.at >= cutoff) ledger.set(id, rec);
  }
  const withMedia = [...ledger.entries()]
    .filter(([, r]) => r.file)
    .sort((a, b) => a[1].at - b[1].at);
  const overflow = Math.max(0, withMedia.length - MEDIA_QUEUE_MAX);
  for (let i = 0; i < overflow; i++) {
    dropFromVault(withMedia[i][1].file);
    withMedia[i][1].file = null;
  }
  for (let i = overflow; i < withMedia.length; i++) {
    mediaQueue.push({ id: withMedia[i][0], file: withMedia[i][1].file });
  }
}
loadLedger();

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writeJsonAtomic(LEDGER_FILE(), Object.fromEntries(ledger));
  }, 3000);
  saveTimer.unref?.();
}

function enqueueMedia(id, file) {
  if (!id || !file) return;
  mediaQueue.push({ id, file });
  while (mediaQueue.length > MEDIA_QUEUE_MAX) {
    const old = mediaQueue.shift();
    dropFromVault(old.file);
    const rec = ledger.get(old.id);
    if (rec && rec.file === old.file) rec.file = null;
  }
}

const WRAPPER_KEYS = [
  "ephemeralMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "documentWithCaptionMessage",
];

function unwrapMessage(message) {
  let cur = message;
  for (let i = 0; i < 6 && cur && typeof cur === "object"; i++) {
    if (cur.protocolMessage) return cur;
    let moved = false;
    for (const k of WRAPPER_KEYS) {
      if (cur[k]?.message) {
        cur = cur[k].message;
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }
  return cur;
}

function extractBodyText(m) {
  if (!m) return "";
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    ""
  ).trim();
}

function extractMediaNode(m) {
  if (!m) return null;
  if (m.imageMessage) return { kind: "image", node: m.imageMessage, ext: ".jpg" };
  if (m.videoMessage) return { kind: "video", node: m.videoMessage, ext: ".mp4" };
  if (m.audioMessage) return { kind: "audio", node: m.audioMessage, ext: ".ogg" };
  if (m.stickerMessage) return { kind: "sticker", node: m.stickerMessage, ext: ".webp" };
  if (m.documentMessage) return { kind: "document", node: m.documentMessage, ext: ".bin" };
  return null;
}

function resolveTargetChat(st, chat, bot) {
  if (st.dest === "chat") return chat;
  return global.db?.settings?.ownerJid || bot?.config?.owners?.[0]?.jid || chat;
}

/**
 * استدعِ هذه الدالة على كل رسالة واردة من sock.ev.on("messages.upsert")
 */
export async function handleGhostMessage(sock, msg, bot, { replay = false } = {}) {
  try {
    if (!msg?.message || !msg?.key?.id) return;
    const chat = msg.key.remoteJid;
    if (!chat || chat === "status@broadcast") return;

    const st = readState();
    if (!st.on && !st.edit) return;
    if (replay) return;

    const unwrapped = unwrapMessage(msg.message);
    const pm = unwrapped?.protocolMessage;

    // 1) رسالة محذوفة (REVOKE)
    if (pm && (pm.type === TYPE_REVOKE || pm.type === 0) && pm.key?.id) {
      if (!st.on) return;
      const rec = ledger.get(pm.key.id);
      if (!rec) return;
      const target = resolveTargetChat(st, chat, bot);
      const senderNum = String(rec.sender || "").split("@")[0];
      const header = [
        `╭─┈─┈─⟞ 👻 رسالة محذوفة (Ghost) ⟝─┈─┈─╮`,
        `┃ 👤 المرسل: @${senderNum}`,
        `┃ 💬 المحادثة: ${chat.endsWith("@g.us") ? "مجموعة" : "خاص"}`,
        rec.text ? `┃ 📝 النص: ${rec.text}` : null,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ]
        .filter(Boolean)
        .join("\n");

      const mentions = rec.sender ? [rec.sender] : [];
      if (rec.file && fs.existsSync(rec.file)) {
        const buf = fs.readFileSync(rec.file);
        if (rec.kind === "image") {
          await sock.sendMessage(target, { image: buf, caption: header, mentions });
        } else if (rec.kind === "video") {
          await sock.sendMessage(target, { video: buf, caption: header, mentions });
        } else if (rec.kind === "audio") {
          await sock.sendMessage(target, { text: header, mentions });
          await sock.sendMessage(target, { audio: buf, mimetype: rec.mimetype || "audio/ogg; codecs=opus" });
        } else if (rec.kind === "sticker") {
          await sock.sendMessage(target, { text: header, mentions });
          await sock.sendMessage(target, { sticker: buf });
        } else {
          await sock.sendMessage(target, {
            document: buf,
            fileName: rec.fileName || "deleted_file",
            mimetype: rec.mimetype || "application/octet-stream",
            caption: header,
            mentions,
          });
        }
      } else {
        await sock.sendMessage(target, { text: header, mentions });
      }
      return;
    }

    // 2) رسالة معدّلة (MESSAGE_EDIT)
    if (pm && (pm.type === TYPE_MESSAGE_EDIT || pm.type === 14) && pm.key?.id) {
      if (!st.edit) return;
      const rec = ledger.get(pm.key.id);
      const newText = extractBodyText(unwrapMessage(pm.editedMessage));
      if (!rec || !newText || rec.text === newText) return;

      const target = resolveTargetChat(st, chat, bot);
      const senderNum = String(rec.sender || "").split("@")[0];
      const text = [
        `╭─┈─┈─⟞ ✏️ رسالة معدّلة (Ghost Edit) ⟝─┈─┈─╮`,
        `┃ 👤 المرسل: @${senderNum}`,
        `┃ 📜 قبل التعديل: ${rec.text || "(فارغ)"}`,
        `┃ 🆕 بعد التعديل: ${newText}`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n");
      rec.text = newText;
      scheduleSave();
      await sock.sendMessage(target, { text, mentions: rec.sender ? [rec.sender] : [] });
      return;
    }

    // 3) تخزين الرسالة العادية في السجل
    if (msg.key.fromMe) return;
    const text = extractBodyText(unwrapped);
    const media = extractMediaNode(unwrapped);
    if (!text && !media) return;

    const record = {
      id: msg.key.id,
      chat,
      sender: msg.key.participant || chat,
      text,
      kind: media?.kind || "text",
      mimetype: media?.node?.mimetype || "",
      fileName: media?.node?.fileName || "",
      file: null,
      at: Date.now(),
    };

    if (media && Number(media.node.fileLength || 0) <= MAX_MEDIA_BYTES) {
      try {
        const stream = await downloadContentFromMessage(media.node, media.kind);
        const chunks = [];
        let total = 0;
        for await (const chunk of stream) {
          total += chunk.length;
          if (total > MAX_MEDIA_BYTES) {
            chunks.length = 0;
            break;
          }
          chunks.push(chunk);
        }
        if (chunks.length) {
          const out = vaultMediaName(media.ext);
          fs.writeFileSync(out, Buffer.concat(chunks));
          record.file = out;
          enqueueMedia(record.id, out);
        }
      } catch {}
    }

    ledger.set(record.id, record);
    while (ledger.size > LEDGER_MAX) {
      const oldestKey = ledger.keys().next().value;
      const old = ledger.get(oldestKey);
      if (old?.file) dropFromVault(old.file);
      ledger.delete(oldestKey);
    }
    scheduleSave();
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
        `╭─┈─┈─⟞ 👻 نظام الشبح ⟝─┈─┈─╮`,
        `┃ 🗑️ كشف الحذف: *${st.on ? "مفعّل ✅" : "متوقف ❌"}*`,
        `┃ ✏️ كشف التعديل: *${st.edit ? "مفعّل ✅" : "متوقف ❌"}*`,
        `┃ 📬 وجهة الإرسال: *${st.dest === "chat" ? "نفس المحادثة" : "خاص المالك"}*`,
        `┃ 📦 الرسائل المحفوظة: *${ledger.size}*`,
        `┃`,
        `┃ 💡 *الأوامر:*`,
        `┃ • \`.شبح تشغيل\` / \`.شبح ايقاف\``,
        `┃ • \`.شبح تعديل تشغيل\` / \`.شبح تعديل ايقاف\``,
        `┃ • \`.شبح وجهة المالك\` / \`.شبح وجهة المحادثة\``,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        `> *${IDENTITY.signature}*`,
      ].join("\n")
    );
  }

  if (a0 === "on" || a0 === "تفعيل" || a0 === "تشغيل") {
    st.on = true;
    writeState(st);
    return m.reply("👻 تم *تفعيل* كشف الرسائل المحذوفة.");
  }
  if (a0 === "off" || a0 === "ايقاف" || a0 === "إيقاف" || a0 === "تعطيل") {
    st.on = false;
    writeState(st);
    return m.reply("👻 تم *إيقاف* كشف الرسائل المحذوفة.");
  }
  if (a0 === "edit" || a0 === "تعديل") {
    if (a1 === "on" || a1 === "تفعيل" || a1 === "تشغيل") {
      st.edit = true;
      writeState(st);
      return m.reply("✏️ تم *تفعيل* كشف تعديل الرسائل.");
    }
    if (a1 === "off" || a1 === "ايقاف" || a1 === "إيقاف" || a1 === "تعطيل") {
      st.edit = false;
      writeState(st);
      return m.reply("✏️ تم *إيقاف* كشف تعديل الرسائل.");
    }
    return m.reply("💡 استخدم: `.شبح تعديل تشغيل` أو `.شبح تعديل ايقاف`");
  }
  if (a0 === "dest" || a0 === "وجهة") {
    if (a1 === "chat" || a1 === "المحادثة" || a1 === "المحادثه") {
      st.dest = "chat";
      writeState(st);
      return m.reply("📬 سيتم إرسال الرسائل المحذوفة في *نفس المحادثة*.");
    }
    if (a1 === "owner" || a1 === "المالك") {
      st.dest = "owner";
      writeState(st);
      return m.reply("📬 سيتم إرسال الرسائل المحذوفة إلى *خاص المالك*.");
    }
    return m.reply("💡 استخدم: `.شبح وجهة المالك` أو `.شبح وجهة المحادثة`");
  }

  return m.reply("💡 استخدم: `.شبح تشغيل` أو `.شبح ايقاف` أو `.شبح تعديل تشغيل` أو `.شبح وجهة المالك`");
};

handler.command = ["شبح", "الشبح", "مضاد_الحذف", "كشف_المحذوف"];
handler.category = "stealth";
handler.usage = ["شبح [تشغيل|ايقاف|تعديل|وجهة]"];
handler.desc = "كشف الرسائل المحذوفة والمعدّلة تلقائياً";
handler.owner = true;

export default handler;
