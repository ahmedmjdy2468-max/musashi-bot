/**
 * 🔱 MUSASHI BOT · modules/sticker/pack.js
 * .حزمه — إنشاء حزمة ملصقات كاملة من بحث صور (نفس فكرة أمر «حزمه» في Reze-Ai
 * عبر conn.StickerPack في meowsab الرسمية المُحدَّثة)، مع بحث صور محلي من Bing
 * (بدون اعتماد على واجهات خارجية مغلقة) وسقف 20 ملصقاً في الحزمة الواحدة.
 */
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { IDENTITY } from "../../core/theme.js";
import {
  sendStickerPackWithFallback,
  MAX_PACK_ITEMS,
} from "../../lib/stickerPackApi.js";

/* ─── بحث صور Bing (يُعيد روابط صور مباشرة، لا واجهات مغلقة) ─── */
export async function searchPackImages(query, limit = 10) {
  const clean = String(query || "").trim().slice(0, 80);
  if (!clean) return [];
  const cap = Math.min(Math.max(Number(limit) || 10, 1), MAX_PACK_ITEMS);
  const res = await fetch(
    `https://www.bing.com/images/search?q=${encodeURIComponent(clean)}&count=${cap + 10}`,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(25000),
    }
  );
  if (!res.ok) throw new Error(`Bing search failed (${res.status})`);
  const html = await res.text();
  const urls = [
    ...new Set(
      (html.match(/https?:\/\/[^"'\\\s&]+?\.(?:jpg|jpeg|png|webp)/g) || []).map((u) =>
        u.replace(/&amp;/g, "&")
      )
    ),
  ].filter((u) => !/bing\.com|microsoft|msn\.com/i.test(u));
  return urls.slice(0, cap);
}

function packUsage(command) {
  return (
    `*╭─❖ حزمة ملصقات ⚡ ❖*\n` +
    `${SPARK_DIVIDER}\n` +
    `① .${command} <كلمة البحث>\n` +
    `② .${command} <كلمة البحث> | <العدد حتى ${MAX_PACK_ITEMS}>\n` +
    `> مثال: .${command} انمي ساموراي | 20\n` +
    `> تُبحث الصور ثم تُرسل حزمة ملصقات كاملة داخل واتساب\n` +
    `${SPARK_DIVIDER}\n` +
    `${plainCreditLine()}`
  );
}

const handler = async (m, { conn, command, text }) => {
  const query = String(text || "").trim();
  if (!query) return m.reply(packUsage(command));

  let [word, countRaw] = query.split("|").map((v) => v.trim());
  let count = Number(countRaw) || 10;
  if (!word) return m.reply(packUsage(command));

  try {
    await m.react?.("⏳");
    const urls = await searchPackImages(word, count);
    if (!urls.length) {
      await m.react?.("❌");
      return m.reply(
        `*╭─❖ لم أجد نتائج ❖*\n` +
          `${SPARK_DIVIDER}\n` +
          `> البحث: ${word}\n` +
          `> جرّب كلمة بحث أخرى\n` +
          `${SPARK_DIVIDER}\n` +
          `${plainCreditLine()}`
      );
    }

    const result = await sendStickerPackWithFallback(conn, m.chat, {
      files: urls,
      pack: word.slice(0, 32),
      author: IDENTITY?.developerName,
      m,
    });

    await m.react?.("✅");
    if (result?.mode === "fallback") {
      await m.reply(
        `*╭─❖ حزمة ملصقات ❖*\n` +
          `${SPARK_DIVIDER}\n` +
          `> تعذّر إرسال الحزمة الموحّدة (قيود رفع ميمديا) — أُرسلت ${result.count} ملصقات فرادى.\n` +
          `${SPARK_DIVIDER}\n` +
          `${plainCreditLine()}`
      );
    }
  } catch (err) {
    console.error("[MUSASHI][plugins/sticker/pack.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(
      `*╭─❖ فشل إنشاء الحزمة ❖*\n` +
        `${SPARK_DIVIDER}\n` +
        `> ${String(err?.message || err).slice(0, 200)}\n` +
        `${SPARK_DIVIDER}\n` +
        `${plainCreditLine()}`
    );
  }
};

handler.usage = ["حزمه"];
handler.command = ["حزمه", "ستيك"];
handler.category = "sticker";
handler.desc = `بحث صور وإنشاء حزمة ملصقات كاملة (حتى ${MAX_PACK_ITEMS} ملصقاً) تُرسل برسالة واحدة — بنفس آلية conn.StickerPack في meowsab الرسمية، بجوهرة ${IDENTITY.developerName}`;

export default handler;
