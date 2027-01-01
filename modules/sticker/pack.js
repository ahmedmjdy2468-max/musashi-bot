/**
 * 🔱 MUSASHI BOT · modules/sticker/pack.js
 * .حزمة_ملصقات <اسم> / .استيك <اسم> — حزمة ملصقات واتساب رسمية
 * (stickerPackMessage) من 30 ملصقاً حقيقياً يُجلب من Giphy،
 * أو حزمة أضافها المالك من صوره (لها الأولوية). لا توليد مربعات نصية.
 * المالك يبني حزمة: ردّ على صورة + .حزمة_ملصقات إضافة <اسم>
 */
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { IDENTITY, OFFICIAL_CHANNEL } from "../../core/theme.js";
import { sendStickerPackWithFallback, MAX_PACK_ITEMS } from "../../lib/stickerPackApi.js";
import {
  listStickerPacks,
  findStickerPack,
  loadPackStickers,
  addUserPackSticker,
  packProgressCard,
  packReadyCard,
  packUnavailableCard,
} from "../../lib/stickerPacks.js";
import { fetchGiphyStickers, GIPHY_ATTRIBUTION } from "../../lib/giphyStickers.js";
import { sendInteractiveCard, quickReplyButton, ctaUrlButton } from "../../lib/interactive.js";
import { publicArabicFailure, publicFailure } from "../../core/publicCopy.js";

function usageCard() {
  const available = listStickerPacks().map((p) => p.name);
  return (
    `*╭─❖ حزمة ملصقات ⚡ ❖*\n${SPARK_DIVIDER}\n` +
    `① .حزمة_ملصقات <اسم الحزمة>\n` +
    `② .استيك <اسم الحزمة>\n` +
    `③ .حزمة_ملصقات قائمة\n` +
    `> مثال: .حزمة_ملصقات ون بيس\n` +
    `> يُجلب 30 ملصقاً حقيقياً من الإنترنت لأي اسم تكتبه\n` +
    (available.length ? `> حزم المالك: ${available.join("، ")}\n` : "") +
    `> تُرسل حزمة واتساب رسمية (حتى ${MAX_PACK_ITEMS} ملصقاً) — اضغطها ثم «إضافة إلى ملصقاتك»\n` +
    `${SPARK_DIVIDER}\n${plainCreditLine()}`
  );
}

async function sendPackCard(conn, m, name, count, mode) {
  const buttons = [quickReplyButton("📦 عرض مجموعة الملصقات", `.حزمة_ملصقات ${name}`)];
  if (OFFICIAL_CHANNEL?.inviteUrl) buttons.push(ctaUrlButton("📢 عرض القناة", OFFICIAL_CHANNEL.inviteUrl));
  return sendInteractiveCard(
    conn,
    m.chat,
    { title: `حزمة ${name}`, body: packReadyCard(name, count, mode), buttons },
    m
  );
}

const handler = async (m, { conn, text }) => {
  const input = String(text || "").trim();
  if (!input) return m.reply(usageCard());

  const [first, ...rest] = input.split(/\s+/);
  const restName = rest.join(" ").trim();

  if (first === "قائمة" || first === "قائمه") return m.reply(usageCard());

  if (first === "إضافة" || first === "اضافة" || first === "اضافه") {
    if (!m.isOwner) return m.reply("❌ إضافة الحزم للمالك فقط — من صوره الخاصة.");
    if (!restName || !m.quoted?.download) {
      return m.reply("ردّ على صورة واكتب: .حزمة_ملصقات إضافة <اسم الحزمة>");
    }
    try {
      const buffer = await m.quoted.download();
      const { name, count } = addUserPackSticker(restName, buffer);
      await m.react?.("✅");
      return m.reply(
        `✅ أُضيف ملصق إلى حزمة «${name}» — الآن ${count}/${MAX_PACK_ITEMS}\n` +
          `> عند اكتمالها جرّب: .حزمة_ملصقات ${name}`
      );
    } catch (err) {
      await m.react?.("❌");
      return m.reply(`❌ ${publicArabicFailure(err, "تعذّر إضافة الملصق الآن")}`);
    }
  }

  const name = input.split("|")[0].trim();
  const pack = findStickerPack(name); // حزم المالك/المرخّصة لها الأولوية

  try {
    await m.react?.("⏳");
    let stickers;
    let sourceNote = "";
    if (pack) {
      stickers = await loadPackStickers(pack);
    } else {
      const fetched = await fetchGiphyStickers(name, { limit: MAX_PACK_ITEMS });
      stickers = fetched.stickers;
      sourceNote = `\n> ${GIPHY_ATTRIBUTION}`;
      if (!stickers.length) {
        await m.react?.("❌");
        return m.reply(packUnavailableCard(name, listStickerPacks().map((p) => p.name)));
      }
    }
    await m.reply(packProgressCard(name, stickers.length) + sourceNote);
    const result = await sendStickerPackWithFallback(conn, m.chat, {
      files: stickers,
      pack: `حزمة ${name}`.slice(0, 32),
      author: IDENTITY?.developerName,
      m,
    });
    await m.react?.("✅");
    await sendPackCard(conn, m, name, stickers.length, result?.mode);
  } catch (err) {
    console.error("[MUSASHI][plugins/sticker/pack.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(
      `*╭─❖ فشل إنشاء الحزمة ❖*\n${SPARK_DIVIDER}\n` +
        `> ${publicFailure(err, "تعذّر تجهيز الحزمة الآن — حاول بعد لحظات")}\n${SPARK_DIVIDER}\n${plainCreditLine()}`
    );
  }
};

handler.usage = ["حزمة_ملصقات <اسم>", "استيك <اسم>"];
handler.command = ["حزمة_ملصقات", "حزمه", "استيك", "ستيك"];
handler.category = "sticker";
handler.desc = `حزمة ملصقات واتساب رسمية من 30 ملصقاً حقيقياً: .حزمة_ملصقات ون بيس أو .استيك ناروتو — بجوهرة ${IDENTITY.developerName}`;

export default handler;
