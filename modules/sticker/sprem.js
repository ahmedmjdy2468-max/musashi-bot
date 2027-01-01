import { createSticker } from "../../core/utils.js";
import { DEVELOPER } from "../../core/theme.js";
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const handler = async (m, { conn, text = "" }) => {
  const q = m.quoted;
  const isMedia = Boolean(
    q && (q.mimetype?.startsWith("image/") || q.mimetype?.startsWith("video/") || q.isSticker)
  );

  if (!isMedia) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | ✨ : ملصق بريميوم\n` +
        ` | 💡 : رد على ملصق أو صورة وأكتب .سبريم\n` +
        ` | 🏷️ : لاسم مخصص: .سبريم اسم | ناشر\n` +
        ` | ✏️ : مثال: .سبريم ملصقاتي | ${DEVELOPER.name}\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  let pack = "ملصقات موساشي";
  let author = DEVELOPER.name;
  const custom = String(text || "").trim();
  if (custom) {
    const [p, a] = custom.split("|").map((s) => s?.trim());
    if (p) pack = p;
    if (a) author = a;
  }

  try {
    await m.react?.("⏳");
    const buffer = await createSticker(await q.download(), {
      mime: q.mimetype,
      pack,
      author,
    });

    await conn.sendMessage(m.chat, { sticker: buffer }, { quoted: m });
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر صناعة الملصق البريميوم: ${publicArabicFailure(err, "حاول لاحقاً")}\n> *${plainCreditLine()}*`);
  }
};

handler.command = ["سبريم"];
handler.category = "sticker";
handler.usage = ["سبريم <اسم الحزمة | الناشر> (رد على ملصق أو صورة)"];
handler.desc = "صناعة ملصق بريميوم باسم حزمة وناشر مخصصين — رد على ملصق أو صورة";

export default handler;
