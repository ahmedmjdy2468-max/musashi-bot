/**
 * 🔱 MUSASHI BOT · modules/islamic/islamic_aljin.js
 * أدوات إسلامية موسّعة (منقولة من Al-Jin):
 *   .سورة / .sora <اسم أو رقم السورة>     ← جلب سورة كاملة أو تلاوة صوتية
 *   .جزء / .para <1-30>                   ← معلومات وبداية الجزء القرآني
 *   .بخاري / .bukhari [رقم]               ← حديث من صحيح البخاري
 *   .مسلم / .muslim [رقم]                 ← حديث من صحيح مسلم
 *   .بحث_قران / .islamsearch <كلمة>       ← البحث في آيات القرآن الكريم
 */
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const SURAH_NAMES_AR = {
  الفاتحة: 1, البقرة: 2, "ال عمران": 3, النساء: 4, المائدة: 5, الانعام: 6, الاعراف: 7,
  الانفال: 8, التوبة: 9, يونس: 10, هود: 11, يوسف: 12, الرعد: 13, ابراهيم: 14, الحجر: 15,
  النحل: 16, الاسراء: 17, الكهف: 18, مريم: 19, طه: 20, الانبياء: 21, الحج: 22, المؤمنون: 23,
  النور: 24, الفرقان: 25, الشعراء: 26, النمل: 27, القصص: 28, العنكبوت: 29, الروم: 30, لقمان: 31,
  السجدة: 32, الاحزاب: 33, سبا: 34, فاطر: 35, يس: 36, الصافات: 37, ص: 38, الزمر: 39,
  غافر: 40, فصلت: 41, الشورى: 42, الزخرف: 43, الدخان: 44, الجاثية: 45, الاحقاف: 46, محمد: 47,
  الفتح: 48, الحجرات: 49, ق: 50, الذاريات: 51, الطور: 52, النجم: 53, القمر: 54, الرحمن: 55,
  الواقعة: 56, الحديد: 57, المجادلة: 58, الحشر: 59, الممتحنة: 60, الصف: 61, الجمعة: 62,
  المنافقون: 63, التغابن: 64, الطلاق: 65, التحريم: 66, الملك: 67, القلم: 68, الحاقة: 69,
  المعارج: 70, نوح: 71, الجن: 72, المزمل: 73, المدثر: 74, القيامة: 75, الانسان: 76, المرسلات: 77,
  النبا: 78, النازعات: 79, عبس: 80, التكوير: 81, الانفطار: 82, المطففين: 83, الانشقاق: 84,
  البروج: 85, الطارق: 86, الاعلى: 87, الغاشية: 88, الفجر: 89, البلد: 90, الشمس: 91, الليل: 92,
  الضحى: 93, الشرح: 94, التين: 95, العلق: 96, القدر: 97, البينة: 98, الزلزلة: 99, العاديات: 100,
  القارعة: 101, التكاثر: 102, العصر: 103, الهمزة: 104, الفيل: 105, قريش: 106, الماعون: 107,
  الكوثر: 108, الكافرون: 109, النصر: 110, المسد: 111, الاخلاص: 112, الفلق: 113, الناس: 114,
};

function resolveSurahNumber(input) {
  const raw = String(input || "").trim();
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return n >= 1 && n <= 114 ? n : null;
  }
  const clean = raw
    .replace(/^سورة\s+/u, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ة")
    .trim();
  for (const [name, num] of Object.entries(SURAH_NAMES_AR)) {
    const normName = name.replace(/[أإآ]/g, "ا");
    if (normName === clean || normName.replace(/^ال/, "") === clean.replace(/^ال/, "")) {
      return num;
    }
  }
  return null;
}

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const handler = async (m, { command, text = "", conn }) => {
  const cmd = String(command || "").toLowerCase();
  const q = String(text || "").trim();

  try {
    // 1) سورة / sora
    if (cmd === "سورة" || cmd === "سوره" || cmd === "sora" || cmd === "surah") {
      const num = resolveSurahNumber(q);
      if (!num) {
        return m.reply("📖 الاستخدام: `.سورة الكهف` أو `.سورة 18` (من 1 إلى 114)");
      }
      const data = await fetchJson(`https://api.alquran.cloud/v1/surah/${num}/ar.alafasy`);
      const s = data?.data;
      if (!s) return m.reply("❌ تعذّر جلب بيانات السورة.");

      const verses = (s.ayahs || [])
        .slice(0, 20)
        .map((a) => `${a.text} ﴿${a.numberInSurah}﴾`)
        .join(" ");
      const more = s.numberOfAyahs > 20 ? `\n\n_...عرض أول 20 آية من أصل ${s.numberOfAyahs} آية_` : "";
      const audioUrl = `https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/${num}.mp3`;

      await m.reply(
        [
          `╭─┈─┈─⟞ 📖 ${s.name} ⟝─┈─┈─╮`,
          `┃ 🔢 الرقم: ${s.number} · الآيات: ${s.numberOfAyahs}`,
          `┃ 📍 النزول: ${s.revelationType === "Meccan" ? "مكية" : "مدنية"}`,
          `╰─┈─┈─⟞ 🕌 ⟝─┈─┈─╯`,
          "",
          verses + more,
          `> *${IDENTITY.signature}*`,
        ].join("\n")
      );

      // إرسال التلاوة الصوتية إن كانت السورة قصيرة أو متوسطة
      if (conn?.sendMessage && s.numberOfAyahs <= 120) {
        await conn
          .sendMessage(
            m.chat,
            { audio: { url: audioUrl }, mimetype: "audio/mpeg", fileName: `surah-${num}.mp3` },
            { quoted: m }
          )
          .catch(() => {});
      }
      return;
    }

    // 2) جزء / para
    if (cmd === "جزء" || cmd === "para" || cmd === "juz") {
      const n = Number(q);
      if (!Number.isInteger(n) || n < 1 || n > 30) {
        return m.reply("📖 الاستخدام: `.جزء <رقم من 1 إلى 30>`\nمثال: `.جزء 30`");
      }
      const data = await fetchJson(`https://api.alquran.cloud/v1/juz/${n}/quran-uthmani`);
      const ayahs = data?.data?.ayahs || [];
      if (!ayahs.length) return m.reply("❌ تعذّر جلب الجزء.");

      const first = ayahs[0];
      const last = ayahs[ayahs.length - 1];
      const preview = ayahs
        .slice(0, 8)
        .map((a) => `${a.text} ﴿${a.numberInSurah}﴾`)
        .join(" ");

      return m.reply(
        [
          `╭─┈─┈─⟞ 📖 الجزء ${n} من القرآن الكريم ⟝─┈─┈─╮`,
          `┃ ▶️ البداية: ${first.surah?.name} (آية ${first.numberInSurah})`,
          `┃ ⏹️ النهاية: ${last.surah?.name} (آية ${last.numberInSurah})`,
          `┃ 🔢 عدد الآيات: ${ayahs.length}`,
          `╰─┈─┈─⟞ 🕌 ⟝─┈─┈─╯`,
          "",
          preview + "\n...",
          `> *${IDENTITY.signature}*`,
        ].join("\n")
      );
    }

    // 3) صحيح البخاري / صحيح مسلم
    if (cmd === "بخاري" || cmd === "bukhari" || cmd === "مسلم" || cmd === "muslim") {
      const isMuslim = cmd === "مسلم" || cmd === "muslim";
      const bookSlug = isMuslim ? "ara-muslim" : "ara-bukhari";
      const bookTitle = isMuslim ? "صحيح مسلم" : "صحيح البخاري";
      const maxNum = isMuslim ? 3033 : 7563;
      const num = /^\d+$/.test(q) ? Math.min(maxNum, Math.max(1, Number(q))) : Math.floor(Math.random() * 500) + 1;

      const data = await fetchJson(
        `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${bookSlug}/${num}.json`
      );
      const hadith = data?.hadiths?.[0];
      if (!hadith?.text) return m.reply(`❌ لم يتم العثور على الحديث رقم ${num} في ${bookTitle}.`);

      return m.reply(
        [
          `╭─┈─┈─⟞ 📜 ${bookTitle} — حديث #${num} ⟝─┈─┈─╮`,
          `╰─┈─┈─⟞ 🕌 ⟝─┈─┈─╯`,
          "",
          String(hadith.text).trim().slice(0, 3500),
          "",
          `> *${IDENTITY.signature}*`,
        ].join("\n")
      );
    }

    // 4) بحث في القرآن الكريم
    if (cmd === "بحث_قران" || cmd === "بحث_قرآن" || cmd === "islamsearch") {
      if (!q) return m.reply("🔍 الاستخدام: `.بحث_قران الصبر`");
      const data = await fetchJson(
        `https://api.alquran.cloud/v1/search/${encodeURIComponent(q)}/all/ar`
      );
      const matches = data?.data?.matches || [];
      if (!matches.length) return m.reply(`🔍 لم يتم العثور على آيات تحتوي على: *${q}*`);

      const lines = matches.slice(0, 8).map((a, i) =>
        `${i + 1}. ${a.text}\n   └ *${a.surah?.name}* — آية ${a.numberInSurah}`
      );
      return m.reply(
        [
          `╭─┈─┈─⟞ 🔍 نتائج البحث القرآني (${matches.length}) ⟝─┈─┈─╮`,
          `╰─┈─┈─⟞ 🕌 ⟝─┈─┈─╯`,
          "",
          lines.join("\n\n"),
          "",
          `> *${IDENTITY.signature}*`,
        ].join("\n")
      );
    }
  } catch (err) {
    return m.reply(`❌ تعذّر إتمام الطلب الإسلامي حالياً: ${publicArabicFailure(err, "خطأ في الاتصال")}`);
  }
};

handler.command = ["سورة", "سوره", "جزء", "بخاري", "مسلم", "بحث_قران", "بحث_قرآن"];
handler.category = "islamic";
handler.usage = ["سورة <اسم/رقم>", "جزء <1-30>", "بخاري <رقم>", "مسلم <رقم>", "بحث_قران <كلمة>"];
handler.desc = "سور القرآن وتلاواتها والأجزاء وأحاديث البخاري ومسلم والبحث القرآني";

export default handler;
