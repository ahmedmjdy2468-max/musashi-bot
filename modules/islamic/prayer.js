import { IDENTITY, formatBox } from "../../core/theme.js";

/**
 * 🔱 MUSASHI BOT — إسلاميات (عربي)
 * ------------------------------------------------------------
 * .مواقيت [مدينة]   مواقيت الصلاة (Aladhan API — مجاني بلا مفتاح)
 * .مدينتي <مدينة>   حفظ مدينتك للاستخدام الافتراضي
 * .اذكار            ذكر عشوائي من الأذكار الثابتة
 * .دعاء             دعاء مأثور عشوائي
 * .اية              آية قرآنية عشوائية مع اسم السورة
 */

const ADHKAR = [
  { text: "سُبْحَانَ اللهِ وَبِحَمْدِهِ، سُبْحَانَ اللهِ العَظِيم", note: "كلمتان خفيفتان على اللسان" },
  { text: "لَا إِلَهَ إِلَّا اللهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ المُلْكُ وَلَهُ الحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِير", note: "تُقال عشراً في الصباح والمساء" },
  { text: "أَسْتَغْفِرُ اللهَ وَأَتُوبُ إِلَيْه", note: "أفضل ما قيل" },
  { text: "اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّد", note: "من صلى عليّ صلاة صلى الله عليه بها عشراً" },
  { text: "حَسْبِيَ اللهُ وَنِعْمَ الوَكِيل", note: "دعاء التوكل" },
  { text: "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِالله", note: "كنز من كنوز الجنة" },
  { text: "سُبْحَانَ اللهِ وَالحَمْدُ لِلَّهِ وَلَا إِلَهَ إِلَّا اللهُ وَاللهُ أَكْبَر", note: "أحب الكلام إلى الله" },
  { text: "اللَّهُمَّ إِنِّي أَسْأَلُكَ العَافِيَة", note: "من أفضل الدعاء" },
  { text: "رَضِيتُ بِاللهِ رَبًّا، وَبِالإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ نَبِيًّا", note: "من قالها وجبت له الجنة" },
  { text: "اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِك", note: "وصية النبي ﷺ لمعاذ" },
];

const DUAS = [
  { text: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّار", source: "البقرة ٢٠١" },
  { text: "رَبِّ اشْرَحْ لِي صَدْرِي وَيَسِّرْ لِي أَمْرِي", source: "طه ٢٥-٢٦" },
  { text: "رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا", source: "آل عمران ٨" },
  { text: "اللَّهُمَّ إِنِّي أَسْأَلُكَ الهُدَى وَالتُّقَى وَالعَفَافَ وَالغِنَى", source: "رواه مسلم" },
  { text: "اللَّهُمَّ أَصْلِحْ لِي دِينِي الَّذِي هُوَ عِصْمَةُ أَمْرِي", source: "رواه مسلم" },
  { text: "رَبِّ زِدْنِي عِلْمًا", source: "طه ١١٤" },
  { text: "رَبَّنَا هَبْ لَنَا مِنْ أَزْوَاجِنَا وَذُرِّيَّاتِنَا قُرَّةَ أَعْيُنٍ", source: "الفرقان ٧٤" },
  { text: "اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الهَمِّ وَالحَزَنِ، وَالعَجْزِ وَالكَسَل", source: "رواه البخاري" },
  { text: "رَبِّ اغْفِرْ لِي وَلِوَالِدَيَّ", source: "نوح ٢٨" },
  { text: "اللَّهُمَّ بَارِكْ لَنَا فِيمَا رَزَقْتَنَا وَقِنَا عَذَابَ النَّار", source: "دعاء مأثور" },
];

const PRAYER_LABELS = {
  Fajr: "الفجر",
  Sunrise: "الشروق",
  Dhuhr: "الظهر",
  Asr: "العصر",
  Maghrib: "المغرب",
  Isha: "العشاء",
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function cleanTime(value) {
  return String(value || "").split(" ")[0];
}

function userRecord(m) {
  try {
    global.db.users[m.sender] ||= {};
    return global.db.users[m.sender];
  } catch {
    return null;
  }
}

async function prayerTimes(city) {
  const url = `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=&method=4`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`❌ خدمة المواقيت أعادت ${res.status}`);
  const json = await res.json();
  if (json?.code !== 200 || !json?.data) throw new Error("❌ لم يُعثر على المدينة، جرّب اسماً آخر.");

  const { timings, date, meta } = json.data;
  return {
    city,
    hijri: date?.hijri ? `${date.hijri.day} ${date.hijri.month?.ar || ""} ${date.hijri.year}` : "",
    gregorian: date?.readable || "",
    timezone: meta?.timezone || "",
    timings,
  };
}

const handler = async (m, { conn, command, text }) => {
  const cmd = String(command || "").toLowerCase();
  const footer = `\n> *${IDENTITY.signature}*`;

  /* ───────── حفظ المدينة ───────── */
  if (cmd === "مدينتي" || cmd === "setcity") {
    const city = String(text || "").trim();
    if (!city) return m.reply("📍 اكتب اسم مدينتك بعد الأمر، مثال: *.مدينتي الرياض*");

    const user = userRecord(m);
    if (user) user.city = city;

    return m.reply(`📍 تم حفظ مدينتك: *${city}*\nالآن *.مواقيت* ستُظهر مواقيتك مباشرة.${footer}`);
  }

  /* ───────── مواقيت الصلاة ───────── */
  if (cmd === "مواقيت" || cmd === "صلاة" || cmd === "اوقات_الصلاة" || cmd === "أوقات_الصلاة" || cmd === "مواقيت_الصلاة" || cmd === "prayer") {
    const user = userRecord(m);
    const city = String(text || "").trim() || user?.city || "Makkah";

    try {
      await m.react?.("🕌");
      const data = await prayerTimes(city);

      const lines = Object.entries(PRAYER_LABELS)
        .map(([key, label]) => `🕰️ *${label}:* ${cleanTime(data.timings[key])}`)
        .join("\n");

      return m.reply(
        `🕌 *مواقيت الصلاة — ${data.city}*\n` +
          (data.hijri ? `📅 ${data.hijri} هـ\n` : "") +
          `\n${lines}\n\n` +
          `🌍 المنطقة الزمنية: ${data.timezone}${footer}`
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/islamic/prayer.js] exception", err?.stack || err);
      await m.react?.("❌");
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
  }

  /* ───────── الأذكار ───────── */
  if (cmd === "اذكار" || cmd === "أذكار" || cmd === "ذكر" || cmd === "dhikr") {
    const item = pick(ADHKAR);
    return m.reply(`📿 *ذكر*\n\n${item.text}\n\n_${item.note}_${footer}`);
  }

  /* ───────── الأدعية ───────── */
  if (cmd === "دعاء" || cmd === "dua") {
    const item = pick(DUAS);
    return m.reply(`🤲 *دعاء*\n\n${item.text}\n\n_${item.source}_${footer}`);
  }

  /* ───────── آية قرآنية ───────── */
  if (cmd === "اية" || cmd === "آية" || cmd === "quran") {
    try {
      await m.react?.("📖");
      const res = await fetch("https://api.alquran.cloud/v1/ayah/random/ar.alafasy", {
        signal: AbortSignal.timeout(20000),
      });
      const json = await res.json();
      const ayah = json?.data;
      if (!ayah?.text) throw new Error("❌ تعذّر جلب الآية.");

      return m.reply(
        `📖 *﴿ ${ayah.text} ﴾*\n\n` +
          `📚 ${ayah.surah?.name || ""} — الآية ${ayah.numberInSurah}\n` +
          `🔢 رقم الآية في المصحف: ${ayah.number}${footer}`
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/islamic/prayer.js] exception", err?.stack || err);
      await m.react?.("❌");
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
  }

  /* ───────── دليل ───────── */
  return m.reply(
    `🕌 *إسلاميات*\n\n` +
      `> *.مواقيت [مدينة]* — مواقيت الصلاة\n` +
      `> *.مدينتي <مدينة>* — حفظ مدينتك\n` +
      `> *.اذكار* — ذكر\n` +
      `> *.دعاء* — دعاء مأثور\n` +
      `> *.اية* — آية قرآنية${footer}`
  );
};

handler.usage = ["مواقيت", "اذكار", "دعاء", "اية", "مدينتي"];
handler.category = "islamic";
handler.command = ["مواقيت", "صلاة", "اوقات_الصلاة", "أوقات_الصلاة", "مواقيت_الصلاة", "مدينتي", "اذكار", "أذكار", "ذكر", "دعاء", "اية", "آية"];

export default handler;
