/**
 * MUSASHI Fun Showcase — free APIs + local Sharp cards
 * Commands: اقتباس، نصيحة، طقس، حظ، انمي، عملة، نكتة، بطاقة
 */
import { card, renderQuoteCard, renderRankCard, rankTitle, progressBar } from "../../core/style.js";
import { IDENTITY, createAdReplyContext, getThemeImage } from "../../core/theme.js";
import { fetchJsonWithRetry } from "../../lib/apiHelper.js";
import { featureKeyFromCommand, assertFeatureOrReply } from "../../core/features.js";

const ARABIC_QUOTES = [
  { q: "السيف بلا عقل... مجرد معدن.", a: "موساشي" },
  { q: "من يسيطر على نفسه أقوى ممن يسيطر على ألف رجل.", a: "ساموراي" },
  { q: "الهدوء في العاصفة... هو فن القتال الحقيقي.", a: "موساشي" },
  { q: "لا تنتظر الفرصة، اصنعها بحد سيفك.", a: "رونين" },
  { q: "الطريق الطويل يبدأ بخطوة صادقة.", a: "حكمة يابانية" },
  { q: "الشجاعة ليست غياب الخوف، بل المضي رغم وجوده.", a: "محارب" },
  { q: "من يعرف متى يتوقف... لا يُهزم.", a: "موساشي" },
];

const ARABIC_TIPS = [
  "اشرب ماء وخذ نفساً عميقاً قبل أي قرار مهم.",
  "نظم مهامك لثلاث فقط اليوم — الجودة أهم من العدد.",
  "تواصل مع صديق تفتقده؛ رسالة قصيرة تكفي.",
  "تعلّم جملة جديدة بلغة تحبها.",
  "أغلق الإشعارات ساعة واحدة وركّز على هدفك.",
  "ابتسم في المرآة — يبدو سخيفاً لكنه يعمل.",
  "اكتب شيئاً تخاف منه ثم اكتب حلاً واحداً فقط.",
];

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function todayKey(sender) {
  const d = new Date();
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}:${sender}`;
}

function dailyLuck(sender) {
  // Stable per day per user
  const key = todayKey(sender);
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  const score = (h % 71) + 30; // 30..100
  const labels = [
    [90, "🔥 يوم أسطوري"],
    [75, "✨ يوم قوي"],
    [60, "⚔️ يوم متوازن"],
    [45, "🌫️ يوم عادي"],
    [0, "🌙 يوم للراحة والتخطيط"],
  ];
  const label = labels.find(([min]) => score >= min)?.[1] || labels.at(-1)[1];
  const tips = [
    "ركّز على مهمة واحدة كبيرة.",
    "تجنّب الجدال الفارغ اليوم.",
    "وقت ممتاز للتعلم أو التدريب.",
    "تواصل مع شخص يدعمك.",
    "رتّب أولوياتك قبل المساء.",
  ];
  return { score, label, tip: tips[h % tips.length] };
}

const handler = async (m, { conn, bot, text, command, args }) => {
  const cmd = String(command || "").toLowerCase();
  const img = getThemeImage(bot);

  // Feature toggle gate (except the help listing command)
  if (!["متعة", "fun"].includes(cmd)) {
    const fKey = featureKeyFromCommand(cmd);
    if (fKey) {
      const gate = assertFeatureOrReply(fKey, m);
      if (gate !== true) return m.reply(gate);
    }
  }

  // —— اقتباس / كوت ——
  if (["اقتباس", "كوت", "quote"].includes(cmd)) {
    let quote = pick(ARABIC_QUOTES);
    try {
      const data = await fetchJsonWithRetry("https://api.quotable.io/random", {}, {
        errorMessage: "تعذر جلب الاقتباس",
        timeoutMs: 8000,
      });
      if (data?.content) {
        quote = { q: data.content, a: data.author || "Unknown" };
      }
    } catch {
      // local fallback already set
    }

    const caption = card({
      title: "اقتباس اليوم",
      icon: "📜",
      accent: "🟡",
      lines: [`“${quote.q}”`, "", `— *${quote.a}*`],
    });

    try {
      const png = await renderQuoteCard({
        quote: quote.q,
        author: quote.a,
        subtitle: IDENTITY.botName,
      });
      await conn.sendMessage(
        m.chat,
        { image: png, caption, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
        { quoted: m }
      );
    } catch {
      await conn.sendMessage(
        m.chat,
        { text: caption, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
        { quoted: m }
      );
    }
    return;
  }

  // —— نصيحة ——
  if (["نصيحة", "نصيحه", "advice"].includes(cmd)) {
    let tip = pick(ARABIC_TIPS);
    try {
      const data = await fetchJsonWithRetry("https://api.adviceslip.com/advice", {}, {
        errorMessage: "تعذر جلب النصيحة",
        timeoutMs: 8000,
      });
      if (data?.slip?.advice) tip = data.slip.advice;
    } catch {}
    const msg = card({
      title: "نصيحة سريعة",
      icon: "💡",
      lines: [tip, "", "_خذها ببساطة وطبّق خطوة واحدة._"],
    });
    return conn.sendMessage(
      m.chat,
      { text: msg, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
      { quoted: m }
    );
  }

  // —— طقس ——
  if (["طقس", "الجو", "weather"].includes(cmd)) {
    const city = (text || args?.join(" ") || "").trim() || "Muscat";
    try {
      const url = `https://wttr.in/${encodeURIComponent(city)}?format=j1`;
      const data = await fetchJsonWithRetry(url, {}, { errorMessage: "تعذر جلب الطقس", timeoutMs: 10000 });
      const cur = data?.current_condition?.[0];
      const area = data?.nearest_area?.[0];
      const name = area?.areaName?.[0]?.value || city;
      const country = area?.country?.[0]?.value || "";
      const temp = cur?.temp_C;
      const feels = cur?.FeelsLikeC;
      const desc = cur?.weatherDesc?.[0]?.value || "";
      const humidity = cur?.humidity;
      const wind = cur?.windspeedKmph;
      const msg = card({
        title: `طقس ${name}`,
        icon: "🌦️",
        lines: [
          country ? `🌍 ${country}` : "",
          `🌡️ الحرارة: *${temp}°C* (تحس كـ ${feels}°C)`,
          `☁️ الحالة: *${desc}*`,
          `💧 الرطوبة: ${humidity}%`,
          `💨 الرياح: ${wind} كم/س`,
          "",
          "_المصدر: wttr.in (مجاني)_",
        ].filter(Boolean),
      });
      return conn.sendMessage(
        m.chat,
        { text: msg, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
        { quoted: m }
      );
    } catch (err) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر جلب طقس *${city}*. جرّب اسم مدينة بالإنجليزي مثل: .طقس Riyadh`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
  }

  // —— حظ اليوم ——
  if (["حظ", "حظي", "luck"].includes(cmd)) {
    const luck = dailyLuck(m.sender);
    const name = m.pushName || m.sender.split("@")[0];
    const msg = card({
      title: `حظ ${name} اليوم`,
      icon: "🔮",
      accent: "🟡",
      lines: [
        `النتيجة: *${luck.score}/100*`,
        progressBar(luck.score),
        `التقييم: *${luck.label}*`,
        "",
        `📌 نصيحة اليوم: ${luck.tip}`,
        "",
        "_الحظ ثابت لنفس الشخص خلال اليوم_",
      ],
    });
    return conn.sendMessage(
      m.chat,
      { text: msg, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
      { quoted: m }
    );
  }

  // —— صورة أنمي ——
  if (["صورة_انمي", "صورة_أنمي", "waifu", "anime"].includes(cmd)) {
    const endpoints = [
      "https://api.waifu.pics/sfw/waifu",
      "https://api.waifu.pics/sfw/neko",
      "https://nekos.best/api/v2/neko",
    ];
    let imageUrl = null;
    for (const ep of endpoints) {
      try {
        const data = await fetchJsonWithRetry(ep, {}, { timeoutMs: 10000, errorMessage: "anime" });
        imageUrl = data?.url || data?.results?.[0]?.url || null;
        if (imageUrl) break;
      } catch {}
    }
    if (!imageUrl) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر جلب صورة أنمي حالياً. حاول لاحقاً.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    const caption = card({
      title: "صورة أنمي",
      icon: "🎌",
      lines: ["استمتع، يا محارب ⚔️", "_مصدر مجاني • SFW_"],
    });
    return conn.sendMessage(
      m.chat,
      {
        image: { url: imageUrl },
        caption,
        contextInfo: createAdReplyContext(m.sender, { bot, img }),
      },
      { quoted: m }
    );
  }

  // —— تحويل عملة بسيط ——
  if (["عملة", "تحويل", "currency"].includes(cmd)) {
    // .عملة 10 USD EUR
    const parts = (text || "").trim().split(/\s+/).filter(Boolean);
    const amount = Number(parts[0]) || 1;
    const from = (parts[1] || "USD").toUpperCase();
    const to = (parts[2] || "EUR").toUpperCase();
    try {
      const data = await fetchJsonWithRetry(
        `https://api.frankfurter.app/latest?amount=${amount}&from=${from}&to=${to}`,
        {},
        { errorMessage: "تعذر التحويل", timeoutMs: 10000 }
      );
      const result = data?.rates?.[to];
      if (result == null) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ عملة غير مدعومة. مثال: *.عملة 10 USD EUR*`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
      const msg = card({
        title: "تحويل عملة",
        icon: "💱",
        lines: [
          `من: *${amount} ${from}*`,
          `إلى: *${result} ${to}*`,
          `التاريخ: ${data.date || "—"}`,
          "",
          "_Frankfurter API — مجاني بدون مفتاح_",
        ],
      });
      return conn.sendMessage(
        m.chat,
        { text: msg, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
        { quoted: m }
      );
    } catch {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ فشل التحويل. مثال صحيح: *.عملة 5 USD SAR* (إن كانت مدعومة)`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
  }

  // —— نكتة خفيفة ——
  if (["نكتة", "نكت", "joke"].includes(cmd)) {
    try {
      const data = await fetchJsonWithRetry(
        "https://v2.jokeapi.dev/joke/Programming,Miscellaneous?blacklistFlags=nsfw,religious,political,racist,sexist,explicit&type=single",
        {},
        { errorMessage: "تعذر جلب النكتة", timeoutMs: 10000 }
      );
      const joke = data?.joke || "السيوف الحادة لا تحتاج نكات... لكن المحارب يحتاج استراحة 😄";
      const msg = card({
        title: "نكتة خفيفة",
        icon: "😄",
        lines: [joke, "", "_مفلترة • آمنة للعائلة_"],
      });
      return conn.sendMessage(
        m.chat,
        { text: msg, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
        { quoted: m }
      );
    } catch {
      return m.reply("😄 حتى النكتة هربت من السيف. حاول مرة ثانية.");
    }
  }

  // —— بطاقة رتبة ——
  if (["بطاقة", "رتبتي", "card"].includes(cmd)) {
    const user = global.db?.users?.[m.sender] || {};
    const level = user.level || 0;
    const xp = user.xp || 0;
    const name = m.pushName || m.sender.split("@")[0];
    const rank = rankTitle(level);
    const caption = card({
      title: "بطاقة المحارب",
      icon: "🪪",
      lines: [
        `الاسم: *${name}*`,
        `الرتبة: *${rank}*`,
        `المستوى: *${level}*`,
        `XP: *${xp}*`,
        progressBar(Math.min(100, (xp % 1000) / 10)),
      ],
    });
    try {
      const png = await renderRankCard({ name, level, xp, rank });
      await conn.sendMessage(
        m.chat,
        { image: png, caption, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
        { quoted: m }
      );
    } catch {
      await conn.sendMessage(
        m.chat,
        { text: caption, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
        { quoted: m }
      );
    }
    return;
  }

  return m.reply(
    card({
      title: "أوامر المتعة",
      icon: "✨",
      lines: [
        "*.اقتباس* — بطاقة اقتباس أنيقة",
        "*.نصيحة* — نصيحة سريعة",
        "*.طقس مدينة* — طقس مجاني",
        "*.حظ* — حظك اليوم",
        "*.صورة_انمي* — صورة أنمي SFW",
        "*.عملة 10 USD EUR* — تحويل",
        "*.نكتة* — نكتة خفيفة",
        "*.بطاقة* — بطاقة رتبة",
      ],
    })
  );
};

handler.command = ["اقتباس", "كوت", "نصيحة", "نصيحه", "حظ", "حظي", "صورة_انمي", "صورة_أنمي", "تحويل", "نكت", "بطاقة", "رتبتي", "متعة"];
handler.usage = ["اقتباس", "نصيحة", "حظ", "صورة_انمي", "بطاقة"];
handler.category = "games";
handler.desc = "أوامر متعة وتصميم بطاقات بدون مفاتيح مدفوعة";

export default handler;
