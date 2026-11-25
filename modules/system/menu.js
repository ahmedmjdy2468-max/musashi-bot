/**
 * 🔱 MUSASHI BOT · modules/system/menu.js
 * قائمة أوامر احترافية منظمة بأسلوب Al-Jin:
 * - كل أمر يظهر منفرداً وتحته شرح واضح وشفاف (اقتباس واتساب `> ...`) يشرح بالتفصيل ماذا يفعل الأمر وكيف يُستخدم.
 */
import { IDENTITY, OFFICIAL_CHANNEL, getThemeImage, createAdReplyContext } from "../../core/theme.js";
import { resolveInstanceOwner, isInstanceOwner, isDeveloper } from "../../core/config.js";
import { getCommandDoc } from "../../core/commandDocs.js";
import { renderMenuBannerCard } from "../../core/design/cards.js";
import { sendSectionMenu } from "../../lib/interactive.js";

export const CATEGORIES = [
  { id: 1,  key: "info",      icon: "⚡", name: "النظام والمعلومات",     aliases: ["info", "system", "general"] },
  { id: 2,  key: "stealth",   icon: "👻", name: "الشبح والمراقبة",       aliases: ["stealth", "ghost", "peek", "lurk"] },
  { id: 3,  key: "downloads", icon: "📥", name: "التحميلات والوسائط",    aliases: ["downloads", "download", "media"] },
  { id: 4,  key: "movies",    icon: "🎬", name: "الأفلام والترجمة",      aliases: ["movies", "movie", "subtitle"] },
  { id: 5,  key: "ai",        icon: "🤖", name: "الذكاء الاصطناعي",      aliases: ["ai", "gpt", "gemini"] },
  { id: 6,  key: "documents", icon: "📊", name: "المستندات والعروض",     aliases: ["documents", "docs", "ppt", "pdf"] },
  { id: 7,  key: "tools",     icon: "🛠️", name: "الأدوات والخدمات",      aliases: ["tools", "tool", "utility"] },
  { id: 8,  key: "sticker",   icon: "🎨", name: "الملصقات والشعارات",    aliases: ["sticker", "stickers", "logos"] },
  { id: 9,  key: "voices",    icon: "🎙️", name: "الصوتيات والمؤثرات",    aliases: ["voices", "voice", "audio"] },
  { id: 10, key: "islamic",   icon: "🕌", name: "الإسلاميات",            aliases: ["islamic", "quran", "hadith"] },
  { id: 11, key: "admin",     icon: "🛡️", name: "إدارة وحماية المجموعة", aliases: ["admin", "admins", "settings", "protection"] },
  { id: 12, key: "group",     icon: "👥", name: "المجموعات والألقاب",    aliases: ["group", "groups", "nicknames", "guild"] },
  { id: 13, key: "games",     icon: "🎮", name: "الألعاب والترفيه",      aliases: ["games", "game", "fun", "gif"] },
  { id: 14, key: "samurai",   icon: "⛩️", name: "الساموراي والعشائر",    aliases: ["samurai", "clans"] },
  { id: 15, key: "gacha",     icon: "🎴", name: "شخصيات الأنمي",         aliases: ["gacha", "anime_cards"] },
  { id: 16, key: "duels",     icon: "⚔️", name: "ساحة المبارزات",        aliases: ["duels", "duel", "pvp"] },
  { id: 17, key: "quests",    icon: "📜", name: "المهام اليومية",        aliases: ["quests", "quest"] },
  { id: 18, key: "bank",      icon: "💰", name: "الاقتصاد والمستويات",   aliases: ["bank", "economy"] },
  { id: 19, key: "search",    icon: "🌐", name: "البحث",                 aliases: ["search", "web"] },
  { id: 20, key: "sub",       icon: "🟢", name: "البوتات الفرعية",       aliases: ["sub", "subs"] },
  { id: 21, key: "owner",     icon: "👑", name: "أوامر المالك",          aliases: ["owner"] },
];

export const getCategoryById = (n) => CATEGORIES.find((c) => c.id === Number(n));

function normalizeKey(str) {
  return String(str || "").trim().toLowerCase();
}

function getCategoryForCommand(cmdObj) {
  const raw = normalizeKey(cmdObj?.category || "other");
  for (const cat of CATEGORIES) {
    if (cat.key === raw || cat.aliases.includes(raw)) return cat;
  }
  return CATEGORIES.find((c) => c.key === "tools");
}

function collectCommandsByCategory(bot, { isOwnerUser = false, isAdminUser = false, isSubBot = false } = {}) {
  const all = typeof bot?.getAllCommands === "function" ? bot.getAllCommands() : [];
  const grouped = new Map(CATEGORIES.map((c) => [c.key, []]));
  const seenFiles = new Set();
  const seenInCat = new Map(CATEGORIES.map((c) => [c.key, new Set()]));

  for (const cmdObj of all) {
    const names = Array.isArray(cmdObj?.command) ? cmdObj.command : [];
    if (!names.length) continue;

    // إخفاء الأوامر غير المسموح للمستخدم الحالي بتنفيذها
    const isOwnerOnlyCmd = Boolean(cmdObj.owner || cmdObj.menuRole === "owner");
    const isAdminOnlyCmd = Boolean(cmdObj.admin || cmdObj.menuRole === "admin");
    if (isOwnerOnlyCmd && !isOwnerUser) continue;
    if (isAdminOnlyCmd && !isAdminUser && !isOwnerUser) continue;
    if (cmdObj.noSub && isSubBot) continue;

    const fileKey = cmdObj.__filePath ? `${cmdObj.__filePath}::${names[0]}` : names.join("|");
    if (seenFiles.has(fileKey)) continue;
    seenFiles.add(fileKey);

    const cat = getCategoryForCommand(cmdObj);
    const list = grouped.get(cat.key);
    const catSeen = seenInCat.get(cat.key);
    const fallbackDesc = String(cmdObj.desc || cmdObj.description || "").trim();
    const adminUsageSet = new Set(Array.isArray(cmdObj.adminUsage) ? cmdObj.adminUsage : []);
    const ownerUsageSet = new Set(Array.isArray(cmdObj.ownerUsage) ? cmdObj.ownerUsage : []);

    // عرض كل أمر مستقل مع شرحه الخاص
    const rawEntries =
      Array.isArray(cmdObj.usage) && cmdObj.usage.length
        ? cmdObj.usage.map((u) => String(u).trim()).filter(Boolean)
        : [names[0]];

    for (const usageLine of rawEntries) {
      const cmdWord = usageLine.split(/[\s/]+/)[0].replace(/^[./!#]+/, "").trim();
      if (!cmdWord || catSeen.has(cmdWord)) continue;
      const lineOwnerOnly = isOwnerOnlyCmd || ownerUsageSet.has(cmdWord);
      const lineAdminOnly = isAdminOnlyCmd || adminUsageSet.has(cmdWord);
      if (lineOwnerOnly && !isOwnerUser) continue;
      if (lineAdminOnly && !isAdminUser && !isOwnerUser) continue;

      catSeen.add(cmdWord);

      const desc = getCommandDoc(cmdWord, fallbackDesc);
      list.push({
        cmd: cmdWord,
        usage: usageLine,
        desc,
        ownerOnly: lineOwnerOnly,
        adminOnly: lineAdminOnly,
      });
    }
  }

  for (const [, arr] of grouped) {
    arr.sort((a, b) => a.cmd.localeCompare(b.cmd, "ar"));
  }
  return grouped;
}

export function formatCommandBlock(item, prefix = ".") {
  const tag = item.ownerOnly ? " 👑" : item.adminOnly ? " 🛡️" : "";
  return `🔹 *${prefix}${item.usage}*${tag}\n> ${item.desc}`;
}

function chunkBlocks(header, blocks, footer, maxLen = 3600) {
  const chunks = [];
  let cur = header;
  for (const block of blocks) {
    const addition = `\n\n${block}`;
    if (cur.length + addition.length + footer.length + 4 > maxLen && cur !== header) {
      chunks.push(cur);
      cur = block;
    } else {
      cur += addition;
    }
  }
  if (cur) chunks.push(`${cur}\n\n${footer}`);
  return chunks;
}

function formatMainMenu(grouped, { prefix, ownerName, isOwnerUser, totalCmds }) {
  const uptimeSec = Math.floor(process.uptime());
  const h = Math.floor(uptimeSec / 3600);
  const min = Math.floor((uptimeSec % 3600) / 60);
  const ramMB = Math.round(process.memoryUsage().rss / 1024 / 1024);

  const lines = [
    `╭─┈─┈─⟞ 🔱 ${IDENTITY.botName} ⟝─┈─┈─╮`,
    `┃ 👑 المالك: *${ownerName}*`,
    `┃ ⚡ الأوامر: *${totalCmds}* · الرام: *${ramMB} MB*`,
    `┃ ⏱️ التشغيل: *${h}س ${min}د*`,
    `╰─┈─┈─⟞ ⚔️ الأقسام ⟝─┈─┈─╯`,
    ``,
  ];

  for (const cat of CATEGORIES) {
    if (cat.key === "owner" && !isOwnerUser) continue;
    const count = (grouped.get(cat.key) || []).length;
    if (!count) continue;
    lines.push(`*${cat.id}.* ${cat.icon} *${cat.name}* (${count} أمر)`);
  }

  lines.push(
    ``,
    `╭─┈─┈─⟞ 💡 طريقة التصفح ⟝─┈─┈─╮`,
    `┃ • اكتب *${prefix}اوامر <رقم القسم>* لعرض أوامره مع شرح كل أمر`,
    `┃ • اكتب *${prefix}اوامر الكل* لعرض جميع الأوامر مع شروحاتها`,
    `┃ • اكتب *${prefix}مساعدة <اسم الأمر>* لشرح تفصيلي لأي أمر`,
    `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    `> *${IDENTITY.signature}*`
  );
  return lines.join("\n");
}

export function formatCategoryChunks(cat, items, prefix = ".") {
  const header = `╭─┈─┈─⟞ ${cat.icon} ${cat.name} (${items.length} أمر) ⟝─┈─┈─╮`;
  const blocks = items.map((item) => formatCommandBlock(item, prefix));
  const footer = [
    `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    `> 💡 لشرح ومثال أي أمر: *${prefix}مساعدة <الأمر>* · للعودة للأقسام: *${prefix}اوامر*`,
  ].join("\n");
  return chunkBlocks(header, blocks, footer);
}

function formatAllChunks(grouped, { prefix, isOwnerUser }) {
  const allChunks = [];
  for (const cat of CATEGORIES) {
    if (cat.key === "owner" && !isOwnerUser) continue;
    const items = grouped.get(cat.key) || [];
    if (!items.length) continue;
    const header = `${cat.icon} *${cat.name} (${items.length})*`;
    const blocks = items.map((item) => formatCommandBlock(item, prefix));
    allChunks.push(...chunkBlocks(header, blocks, `> *${IDENTITY.signature}*`, 3500));
  }
  return allChunks;
}

const handler = async (m, { conn, bot, text = "", prefix = "." }) => {
  const isOwnerUser = Boolean(
    m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }) || isDeveloper(m?.sender)
  );
  const isAdminUser = Boolean(m?.isAdmin || isOwnerUser);
  const isSubBot = Boolean(bot?.isSubBot);
  const grouped = collectCommandsByCategory(bot, { isOwnerUser, isAdminUser, isSubBot });
  const ownerInfo = resolveInstanceOwner({ bot, conn });
  const ownerName = ownerInfo?.name || IDENTITY.developerName || "Musashi";

  let totalCmds = 0;
  for (const [k, arr] of grouped) {
    if (k === "owner" && !isOwnerUser) continue;
    totalCmds += arr.length;
  }

  const arg = String(text || "").trim();
  const normArg = normalizeKey(arg);

  let messages = [];
  if (normArg === "الكل") {
    messages = formatAllChunks(grouped, { prefix, isOwnerUser });
  } else if (arg) {
    const num = Number(arg.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    const cat =
      (Number.isInteger(num) && getCategoryById(num)) ||
      CATEGORIES.find(
        (c) =>
          c.key === normArg ||
          c.aliases.includes(normArg) ||
          c.name.includes(arg)
      );

    if (!cat) {
      return m.reply(`❌ القسم *${arg}* غير موجود. اكتب \`${prefix}اوامر\` لعرض الأقسام.`);
    }
    if (cat.key === "owner" && !isOwnerUser) {
      return m.reply("⛔ قسم أوامر المالك متاح للمالك فقط.");
    }
    const items = grouped.get(cat.key) || [];
    if (!items.length) {
      if (cat.key === "admin" && !isAdminUser && !isOwnerUser) {
        return m.reply("🛡️ هذا القسم مخصص لمشرفي المجموعة والمالك فقط.");
      }
      return m.reply(`📭 لا توجد أوامر متاحة لك حالياً في قسم *${cat.name}*.`);
    }
    messages = formatCategoryChunks(cat, items, prefix);
  } else {
    messages = [formatMainMenu(grouped, { prefix, ownerName, isOwnerUser, totalCmds })];
  }

  // بناء قائمة الأقسام التفاعلية + الأزرار الثلاثة المتتالية (اختيار قسم · القناة الرسمية · القائمة الرئيسية) مثل البوت القديم
  const visibleCats = CATEGORIES.filter(
    (c) => (c.key !== "owner" || isOwnerUser) && (grouped.get(c.key) || []).length > 0
  );
  const channelUrl = bot?.config?.info?.urls?.channel || OFFICIAL_CHANNEL?.inviteUrl || "https://whatsapp.com/channel/0029Vb92AZxK0IBcXxUWEl3L";
  const rowOf = (c) => ({
    title: Array.from(`${c.icon} ${c.name}`).slice(0, 24).join(""),
    description: `${(grouped.get(c.key) || []).length} أمر مشروح بالكامل`,
    id: `${prefix}اوامر ${c.id}`,
  });

  const s1Keys = new Set(["samurai", "gacha", "duels", "quests", "games", "bank", "group"]);
  const s2Keys = new Set(["ai", "downloads", "movies", "documents", "tools", "sticker", "voices", "search"]);
  const s1Rows = visibleCats.filter((c) => s1Keys.has(c.key)).map(rowOf);
  const s2Rows = visibleCats.filter((c) => s2Keys.has(c.key)).map(rowOf);
  const s3Rows = visibleCats.filter((c) => !s1Keys.has(c.key) && !s2Keys.has(c.key)).map(rowOf);

  const sections = [
    ...(s1Rows.length ? [{ title: "⚔️ الساموراي والألعاب والاقتصاد", rows: s1Rows }] : []),
    ...(s2Rows.length ? [{ title: "🤖 الذكاء والتحميلات والأدوات", rows: s2Rows }] : []),
    ...(s3Rows.length ? [{ title: "🛡️ النظام والإدارة والإسلاميات", rows: s3Rows }] : []),
    {
      title: "⚡ عرض شامل",
      rows: [
        {
          title: "📚 عرض جميع الأوامر",
          description: "يرسل جميع الأقسام والأوامر مشروحة بالتفصيل",
          id: `${prefix}اوامر الكل`,
        },
      ],
    },
  ];

  const stackedThreeButtons = [
    {
      name: "single_select",
      params: { title: "📂 اختر قسماً", sections },
    },
    {
      name: "cta_url",
      params: {
        display_text: "📢 القناة الرسمية",
        url: channelUrl,
      },
    },
    {
      name: "quick_reply",
      params: {
        display_text: "🏠 القائمة الرئيسية",
        id: `${prefix}اوامر`,
      },
    },
  ];

  const img = getThemeImage(bot);

  // القائمة الرئيسية: بانر Cyber-Samurai + الأزرار الثلاثة المتتالية عبر conn.sendButtonNormal المجرّبة في البوت القديم
  if (!arg) {
    const uptimeSec = Math.floor(process.uptime());
    const h = Math.floor(uptimeSec / 3600);
    const min = Math.floor((uptimeSec % 3600) / 60);
    const ramMB = Math.round(process.memoryUsage().rss / 1024 / 1024);

    const bannerPng = await renderMenuBannerCard({
      botName: IDENTITY.botName,
      ownerName,
      totalCommands: totalCmds,
      categoriesCount: visibleCats.length,
      ramMB,
      uptime: `${h}س ${min}د`,
    }).catch(() => null);

    if (typeof conn?.sendButtonNormal === "function") {
      try {
        await conn.sendButtonNormal(
          m.chat,
          {
            media: bannerPng || { url: img },
            mediaType: "image",
            caption: messages[0],
            footer: IDENTITY.signature,
            buttons: stackedThreeButtons,
            mentions: [m.sender].filter(Boolean),
          },
          m
        );
        return;
      } catch (err) {
        console.error("[MUSASHI] menu sendButtonNormal failed:", err?.message || err);
      }
    }

    if (typeof conn?.sendMessage === "function") {
      try {
        await sendSectionMenu(
          conn,
          m.chat,
          {
            title: IDENTITY.botName,
            body: messages[0],
            footer: IDENTITY.signature,
            buttonText: "📂 اختر قسماً",
            sections,
            image: bannerPng,
          },
          m
        );
        return;
      } catch {}
    }
  }

  // عرض قسم معين (مثل .اوامر 14): إذا كانت رسالة واحدة متوسطة نرسلها بـ sendButtonNormal مع نفس الأزرار الثلاثة،
  // وإذا كانت طويلة نرسلها كنص نظيف مضمون التسليم بصحّين (✓✓) بدون forwardedNewsletterMessageInfo
  if (messages.length === 1 && messages[0].length <= 2400 && typeof conn?.sendButtonNormal === "function") {
    try {
      await conn.sendButtonNormal(
        m.chat,
        {
          media: { url: img },
          mediaType: "image",
          caption: messages[0],
          footer: IDENTITY.signature,
          buttons: stackedThreeButtons,
          mentions: [m.sender].filter(Boolean),
        },
        m
      );
      return;
    } catch (err) {
      console.error("[MUSASHI] category sendButtonNormal failed:", err?.message || err);
    }
  }

  if (typeof conn?.sendMessage === "function") {
    for (let i = 0; i < messages.length; i++) {
      await conn.sendMessage(m.chat, { text: messages[i] }, i === 0 ? { quoted: m } : {}).catch(() => m.reply(messages[i]));
    }
    return;
  }

  for (const part of messages) {
    await m.reply(part);
  }
};

handler.command = [
  "الاوامر", "اوامر", "القائمة", "قائمة", "قائمه", "القائمة_الرئيسية", "المهام",
];
handler.category = "info";
handler.usage = ["اوامر", "القائمة"];
handler.desc = "عرض قائمة أوامر البوت المنظمة مع شرح شفاف ومفصل تحت كل أمر";

export default handler;
