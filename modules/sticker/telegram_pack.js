import { SPARK_DIVIDER, infoBox, plainCreditLine } from "../../core/menuStyle.js";

const API_BASE = "https://api.telegram.org";
const MAX_STICKERS = 10;

function getToken() {
  const token = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
  return token || null;
}

async function tgCall(token, method, params) {
  const res = await fetch(`${API_BASE}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => null);
  if (!data?.ok) throw new Error(data?.description || `HTTP ${res.status}`);
  return data.result;
}

function stickerName(input) {
  const raw = String(input || "").trim();
  const fromLink = raw.match(/t\.me\/addstickers\/([A-Za-z0-9_]+)/);
  if (fromLink) return fromLink[1];
  return raw.replace(/^.*[/=]/, "").replace(/[^A-Za-z0-9_]/g, "");
}

const handler = async (m, { conn, text = "" }) => {
  const token = getToken();
  const input = String(text || "").trim();

  if (!token) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 🔑 : خدمة حزم تيليجرام\n` +
        ` | ⚙️ : تحتاج تفعيل توكن بوت تيليجرام\n` +
        ` | 📝 : أضف TELEGRAM_BOT_TOKEN في ملف .env\n` +
        ` | 💬 : احصل عليه من @BotFather مجاناً\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  if (!input) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 🧩 : تحميل حزمة ملصقات تيليجرام\n` +
        ` | ⌨️ : .حزمة_تيلي <اسم الحزمة أو الرابط>\n` +
        ` | ✏️ : مثال: .حزمة_تيلي cats\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  const name = stickerName(input);
  if (!name) {
    return m.reply(`❌ اسم الحزمة غير صالح — مثال: *.حزمة_تيلي cats*`);
  }

  try {
    await m.react?.("⏳");
    const set = await tgCall(token, "getStickerSet", { name });
    const stickers = (set?.stickers || []).slice(0, MAX_STICKERS);
    const kind = set?.is_video ? "فيديو" : set?.is_animated ? "متحرك" : "عادي";

    if (!stickers.length) {
      await m.react?.("❌");
      return m.reply(`❌ لم أجد ملصقات في الحزمة *${name}*.`);
    }

    let sent = 0;
    for (const st of stickers) {
      const file = await tgCall(token, "getFile", { file_id: st.file_id });
      const url = `${API_BASE}/file/bot${token}/${file.file_path}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) continue;
      const buffer = Buffer.from(await res.arrayBuffer());
      const isVideo = /\.(webm|tgs)$/i.test(file.file_path || "");
      if (isVideo) {
        await conn.sendMessage(m.chat, { video: buffer, mimetype: "video/webm" }, {}).catch(() => {});
      } else {
        await conn.sendMessage(m.chat, { sticker: buffer }, {}).catch(() => {});
      }
      sent += 1;
    }

    await m.react?.("✅");
    return m.reply(
      `${infoBox([
        `🧩 : ${set?.name || name}`,
        `النوع : ${kind}`,
        `${sent} : المرسلة`,
      ])}\n${plainCreditLine()}`
    );
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر جلب الحزمة: ${err?.message || "تأكد من الاسم والتوكن"}\n> *${plainCreditLine()}*`);
  }
};

handler.command = ["حزمة_تيلي", "حزمه_تيلي", "حزمة_متحركة"];
handler.category = "sticker";
handler.usage = ["حزمة_تيلي <اسم الحزمة أو الرابط>"];
handler.desc = "تحميل ملصقات حزمة تيليجرام (عادي/متحرك) عبر توكن البوت";

export default handler;
